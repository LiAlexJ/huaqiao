mod session;
mod translate;

use std::env;
use std::sync::{Arc, LazyLock};

use futures_util::{SinkExt, StreamExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc;
use tokio::time::Instant;
use tokio_tungstenite::accept_hdr_async;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::{HeaderValue, StatusCode};

use session::{Event, Sessions};

const TALK_START: u8 = 1;
const AUDIO: u8 = 2;
const TALK_END: u8 = 3;
const HELLO: u8 = 4;
const FLOOR: u8 = 5;
const QUEUE_LENGTH: usize = 64;
const ADDRESS: &str = "127.0.0.1:7000";
pub static API_KEY: LazyLock<HeaderValue> = LazyLock::new(|| {
    let key = env::var("GEMINI_API_KEY").expect("GEMINI_API_KEY isn't set");
    HeaderValue::from_str(&key).expect("GEMINI_API_KEY isn't a valid key")
});
const GEMINI_URL: &str = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

#[tokio::main]
async fn main() {
    LazyLock::force(&API_KEY);
    let sessions = Arc::new(Sessions::default());
    let listener = TcpListener::bind(ADDRESS)
        .await
        .unwrap_or_else(|err| panic!("couldn't listen on {ADDRESS}: {err}"));
    println!("Gemini backend on ws://{ADDRESS}/session/<session ID>");
    loop {
        if let Ok((tcp, _)) = listener.accept().await {
            let _ = tcp.set_nodelay(true);
            tokio::spawn(serve(tcp, sessions.clone()));
        }
    }
}

async fn serve(tcp: TcpStream, sessions: Arc<Sessions>) {
    let mut session_id = None;
    let check_path = |request: &Request, response: Response| {
        session_id = request
            .uri()
            .path()
            .strip_prefix("/session/")
            .filter(|id| !id.is_empty())
            .map(str::to_owned);
        if session_id.is_some() {
            return Ok(response);
        }
        let mut refusal = ErrorResponse::new(None);
        *refusal.status_mut() = StatusCode::NOT_FOUND;
        Err(refusal)
    };
    let Ok(mut socket) = accept_hdr_async(tcp, check_path).await else {
        return;
    };
    let Some(session_id) = session_id else {
        return;
    };
    let (outgoing, mut to_send) = mpsc::channel(QUEUE_LENGTH);
    let (id, events) = sessions.join(&session_id, outgoing).await;
    loop {
        tokio::select! {
            incoming = socket.next() => {
                let bytes = match incoming {
                    Some(Ok(Message::Binary(bytes))) => bytes,
                    Some(Ok(Message::Ping(_) | Message::Pong(_) | Message::Frame(_))) => continue,
                    _ => break,
                };
                if events.send(Event::Message(id, bytes, Instant::now())).await.is_err() {
                    break;
                }
            }
            outgoing = to_send.recv() => {
                let Some(bytes) = outgoing else { break };
                if socket.send(Message::Binary(bytes)).await.is_err() {
                    break;
                }
            }
        }
    }
    sessions.leave(&session_id, id, &events).await;
}
