mod backend;
mod connection;
mod conversation;
mod engine;
mod ws_backend;

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use clap::Parser;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Notify;
use tokio::time::timeout;
use tokio_tungstenite::accept_hdr_async_with_config;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::StatusCode;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;

use backend::Backend;
use conversation::Conversations;
use ws_backend::WsBackend;

pub const MAX_MESSAGE_BYTES: usize = 64 * 1024;
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Parser)]
struct Args {
    #[arg(
        long,
        default_value = "127.0.0.1:8080",
        help = "Address the phones connect to"
    )]
    listen: SocketAddr,
    #[arg(
        long,
        value_name = "HOST:PORT",
        required_unless_present = "backend",
        help = "The SimulInfer server that runs Hy-SimulMT"
    )]
    engine: Option<String>,
    #[arg(
        long,
        value_name = "URL",
        conflicts_with = "engine",
        help = "A backend that handles the whole conversation, e.g. ws://127.0.0.1:7000"
    )]
    backend: Option<String>,
    #[arg(
        long,
        value_name = "MINUTES",
        help = "Exit after this long with nobody talking"
    )]
    idle_exit: Option<u64>,
}

#[tokio::main]
async fn main() {
    let args = Args::parse();
    let listener = TcpListener::bind(args.listen)
        .await
        .unwrap_or_else(|err| panic!("couldn't listen on {}: {err}", args.listen));
    println!("Proxy on ws://{}/connect", args.listen);
    let talked = Arc::new(Notify::new());
    let idle = idle(args.idle_exit, talked.clone());
    match (args.backend, args.engine) {
        (Some(url), _) => run(listener, WsBackend::new(&url, talked), idle).await,
        (None, engine) => {
            let engine = engine.unwrap_or_default();
            run(listener, Conversations::new(&engine, talked), idle).await;
        }
    }
}

async fn run<B: Backend>(listener: TcpListener, backend: B, idle: impl Future<Output = ()>) {
    tokio::select! {
        () = accept(listener, backend) => {}
        () = idle => println!("Nobody has talked for a while, exiting"),
    }
}

async fn accept<B: Backend>(listener: TcpListener, backend: B) {
    loop {
        if let Ok((tcp, _)) = listener.accept().await {
            let _ = tcp.set_nodelay(true);
            tokio::spawn(serve(tcp, backend.clone()));
        }
    }
}

async fn idle(minutes: Option<u64>, talked: Arc<Notify>) {
    let Some(minutes) = minutes else {
        return std::future::pending().await;
    };
    let limit = Duration::from_secs(minutes * 60);
    while timeout(limit, talked.notified()).await.is_ok() {}
}

async fn serve<B: Backend>(tcp: TcpStream, backend: B) {
    let config = WebSocketConfig::default().max_message_size(Some(MAX_MESSAGE_BYTES));
    let only_connect = |request: &Request, response: Response| {
        if request.uri().path() == "/connect" {
            return Ok(response);
        }
        let mut refusal = ErrorResponse::new(None);
        *refusal.status_mut() = StatusCode::NOT_FOUND;
        Err(refusal)
    };
    let handshake = accept_hdr_async_with_config(tcp, only_connect, Some(config));
    if let Ok(Ok(socket)) = timeout(HANDSHAKE_TIMEOUT, handshake).await {
        connection::run(socket, backend).await;
    }
}
