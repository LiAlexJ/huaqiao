mod backend;
mod connection;
mod tls;
mod ws_backend;

use std::sync::Arc;
use std::time::Duration;

use clap::Parser;
use tokio::net::TcpListener;
use tokio::time::timeout;
use tokio_tungstenite::accept_hdr_async_with_config;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::StatusCode;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;

use backend::Backend;
use connection::Io;
use tls::Tls;
use ws_backend::WsBackend;

const LOCAL_ADDRESS: &str = "127.0.0.1:8080";
const PUBLIC_ADDRESS: &str = "0.0.0.0:443";
pub const MAX_MESSAGE_BYTES: usize = 64 * 1024;
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(5);

type Routes<B> = Arc<Vec<(String, B)>>;

#[derive(Parser)]
struct Args {
    #[arg(
        long,
        help = "Serve wss:// on port 443 with a Let's Encrypt certificate for this domain"
    )]
    domain: Option<String>,
    #[arg(
        long = "backend-url",
        value_name = "NAME=URL",
        value_parser = parse_route,
        required = true,
        help = "A backend, e.g. azure=wss://example.com; phones pick it with /connect/<name>, and /connect uses the first"
    )]
    backend_urls: Vec<(String, String)>,
}

#[tokio::main]
async fn main() {
    let args = Args::parse();
    let routes = args
        .backend_urls
        .iter()
        .map(|(name, url)| (name.clone(), WsBackend::new(url)))
        .collect();
    run(args.domain, routes).await;
}

fn parse_route(text: &str) -> Result<(String, String), String> {
    let (name, url) = text.split_once('=').ok_or("expected NAME=URL")?;
    Ok((name.to_owned(), url.to_owned()))
}

async fn run<B: Backend>(domain: Option<String>, routes: Vec<(String, B)>) {
    let routes = Arc::new(routes);
    match domain {
        None => run_local(routes).await,
        Some(domain) => run_public(&domain, routes).await,
    }
}

async fn run_local<B: Backend>(routes: Routes<B>) {
    let listener = listen(LOCAL_ADDRESS).await;
    println!("Proxy on ws://{LOCAL_ADDRESS}/connect");
    loop {
        if let Ok((tcp, _)) = listener.accept().await {
            let _ = tcp.set_nodelay(true);
            tokio::spawn(serve(Box::new(tcp), routes.clone()));
        }
    }
}

async fn run_public<B: Backend>(domain: &str, routes: Routes<B>) {
    let tls: Tls = Tls::start(domain);
    let listener = listen(PUBLIC_ADDRESS).await;
    println!("Proxy on wss://{domain}/connect");
    loop {
        if let Ok((tcp, _)) = listener.accept().await {
            let _ = tcp.set_nodelay(true);
            let (tls, routes) = (tls.clone(), routes.clone());
            tokio::spawn(async move {
                if let Ok(Some(stream)) = timeout(HANDSHAKE_TIMEOUT, tls.accept(tcp)).await {
                    serve(Box::new(stream), routes).await;
                }
            });
        }
    }
}

async fn listen(address: &str) -> TcpListener {
    TcpListener::bind(address)
        .await
        .unwrap_or_else(|err| panic!("couldn't listen on {address}: {err}"))
}
// why does stream need to be a Box<dyn Io>? Prefer static dispatch vs dynamic dispatch.
async fn serve<B: Backend>(stream: Box<dyn Io>, routes: Routes<B>) {
    let config = WebSocketConfig::default().max_message_size(Some(MAX_MESSAGE_BYTES));
    let mut backend = None;
    let pick = |request: &Request, response: Response| {
        backend = route(&routes, request.uri().path());
        if backend.is_some() {
            return Ok(response);
        }
        let mut refusal = ErrorResponse::new(None);
        *refusal.status_mut() = StatusCode::NOT_FOUND;
        Err(refusal)
    };
    let handshake = accept_hdr_async_with_config(stream, pick, Some(config));
    if let Ok(Ok(socket)) = timeout(HANDSHAKE_TIMEOUT, handshake).await
        && let Some(backend) = backend
    {
        connection::run(socket, backend).await;
    }
}

fn route<B: Backend>(routes: &[(String, B)], path: &str) -> Option<B> {
    if path == "/connect" {
        return routes.first().map(|(_, backend)| backend.clone());
    }
    let name = path.strip_prefix("/connect/")?;
    routes
        .iter()
        .find(|(route, _)| route == name)
        .map(|(_, backend)| backend.clone())
}
