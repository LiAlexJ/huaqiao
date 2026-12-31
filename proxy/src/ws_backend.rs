use std::sync::Arc;
use std::time::Duration;

use bytes::Bytes;
use futures_util::{SinkExt, StreamExt};
use tokio::net::TcpStream;
use tokio::sync::Notify;
use tokio::sync::mpsc::{self, Receiver, UnboundedSender};
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, connect_async_with_config};

use crate::MAX_MESSAGE_BYTES;
use crate::backend::{Backend, Link};
use crate::conversation::TALK_START;

const QUEUE_LENGTH: usize = 64;
const CLOSE_TIMEOUT: Duration = Duration::from_secs(5);

type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;

#[derive(Clone)]
pub struct WsBackend {
    url: Arc<str>,
    talked: Arc<Notify>,
}

impl WsBackend {
    pub fn new(url: &str, talked: Arc<Notify>) -> Self {
        Self {
            url: url.trim_end_matches('/').into(),
            talked,
        }
    }
}

impl Backend for WsBackend {
    async fn open(&self, session_id: &str) -> Option<Link> {
        let url = format!("{}/session/{}", self.url, encode(session_id));
        let config = WebSocketConfig::default().max_message_size(Some(MAX_MESSAGE_BYTES));
        let (socket, _) = connect_async_with_config(url, Some(config), true)
            .await
            .ok()?;
        let (to_phone, from_backend) = mpsc::unbounded_channel();
        let (to_backend, from_phone) = mpsc::channel(QUEUE_LENGTH);
        tokio::spawn(forward(socket, from_phone, to_phone, self.talked.clone()));
        Some(Link {
            to_backend,
            from_backend,
        })
    }
}

async fn forward(
    mut socket: Socket,
    mut from_phone: Receiver<Bytes>,
    to_phone: UnboundedSender<Bytes>,
    talked: Arc<Notify>,
) {
    loop {
        tokio::select! {
            outgoing = from_phone.recv() => {
                let Some(bytes) = outgoing else {
                    let _ = timeout(CLOSE_TIMEOUT, socket.close(None)).await;
                    return;
                };
                if bytes.first() == Some(&TALK_START) {
                    talked.notify_one();
                }
                if socket.send(Message::Binary(bytes)).await.is_err() {
                    return;
                }
            }
            incoming = socket.next() => {
                let bytes = match incoming {
                    Some(Ok(Message::Binary(bytes))) => bytes,
                    Some(Ok(Message::Text(text))) => Bytes::from(text),
                    Some(Ok(Message::Ping(_) | Message::Pong(_) | Message::Frame(_))) => continue,
                    _ => return,
                };
                if to_phone.send(bytes).is_err() {
                    return;
                }
            }
        }
    }
}

fn encode(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                char::from(byte).to_string()
            }
            _ => format!("%{byte:02X}"),
        })
        .collect()
}
