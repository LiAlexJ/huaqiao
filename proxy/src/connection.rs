use std::time::Duration;

use bytes::Bytes;
use futures_util::{SinkExt, StreamExt};
use tokio::io::{AsyncRead, AsyncWrite};
use tokio::sync::mpsc::error::TrySendError;
use tokio::time::{Instant, interval, sleep_until, timeout};
use tokio_tungstenite::WebSocketStream;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;

use crate::backend::{Backend, Link};

pub trait Io: AsyncRead + AsyncWrite + Unpin + Send {}

impl<T: AsyncRead + AsyncWrite + Unpin + Send> Io for T {}

type Socket = WebSocketStream<Box<dyn Io>>;

const FIRST_MESSAGE_TIMEOUT: Duration = Duration::from_secs(5);
const OPEN_TIMEOUT: Duration = Duration::from_secs(5);
const IDLE_TIMEOUT: Duration = Duration::from_secs(15);
const SEND_TIMEOUT: Duration = Duration::from_secs(5);
const PING_INTERVAL: Duration = Duration::from_secs(5);

pub async fn run<B: Backend>(mut socket: Socket, backend: B) {
    let Some(session_id) = read_session_id(&mut socket).await else {
        close(
            &mut socket,
            CloseCode::Policy,
            "first message must be the session ID",
        )
        .await;
        return;
    };
    let Ok(Some(link)) = timeout(OPEN_TIMEOUT, backend.open(&session_id)).await else {
        eprintln!("{session_id}: backend didn't open");
        close(&mut socket, CloseCode::Again, "backend unavailable").await;
        return;
    };
    if send(&mut socket, Message::text("ready")).await {
        let mut round_trips = Vec::new();
        let reason = forward_until_closed(&mut socket, link, &mut round_trips).await;
        round_trips.sort();
        let ms = |i: usize| round_trips.get(i).map_or(0, Duration::as_millis);
        eprintln!(
            "{session_id}: phone left ({reason}); round trip min {} median {} max {} ms over {} pings",
            ms(0),
            ms(round_trips.len() / 2),
            ms(round_trips.len().saturating_sub(1)),
            round_trips.len(),
        );
    }
}

async fn read_session_id(socket: &mut Socket) -> Option<String> {
    let Ok(Some(Ok(Message::Text(text)))) = timeout(FIRST_MESSAGE_TIMEOUT, socket.next()).await
    else {
        return None;
    };
    (!text.is_empty()).then(|| text.to_string())
}

async fn forward_until_closed(
    socket: &mut Socket,
    mut link: Link,
    round_trips: &mut Vec<Duration>,
) -> &'static str {
    let mut deadline = Instant::now() + IDLE_TIMEOUT;
    let mut pings = interval(PING_INTERVAL);
    let mut ping_sent = None;
    loop {
        tokio::select! {
            incoming = socket.next() => {
                let Some(Ok(message)) = incoming else { return "connection lost" };
                deadline = Instant::now() + IDLE_TIMEOUT;
                let bytes = match message {
                    Message::Text(text) => Bytes::from(text),
                    Message::Binary(bytes) => bytes,
                    Message::Close(_) => {
                        while let Ok(Some(Ok(_))) = timeout(SEND_TIMEOUT, socket.next()).await {}
                        return "closed";
                    }
                    Message::Pong(_) => {
                        if let Some(sent) = ping_sent.take() {
                            round_trips.push(Instant::now() - sent);
                        }
                        continue;
                    }
                    Message::Ping(_) | Message::Frame(_) => continue,
                };
                if bytes.is_empty() {
                    if !send(socket, Message::Binary(bytes)).await {
                        return "send failed";
                    }
                } else if let Err(error) = link.to_backend.try_send(bytes) {
                    if let TrySendError::Closed(_) = error {
                        close(socket, CloseCode::Again, "backend unavailable").await;
                        return "backend closed";
                    }
                    eprintln!("dropped a message: backend queue full");
                }
            }
            outgoing = link.from_backend.recv() => {
                let Some(bytes) = outgoing else {
                    close(socket, CloseCode::Again, "backend unavailable").await;
                    return "backend closed";
                };
                if !send(socket, Message::Binary(bytes)).await {
                    return "send failed";
                }
            }
            _ = pings.tick() => {
                ping_sent = Some(Instant::now());
                if !send(socket, Message::Ping(Bytes::new())).await {
                    return "send failed";
                }
            }
            _ = sleep_until(deadline) => {
                close(socket, CloseCode::Normal, "no messages for 15 seconds").await;
                return "idle";
            }
        }
    }
}

async fn send(socket: &mut Socket, message: Message) -> bool {
    matches!(
        timeout(SEND_TIMEOUT, socket.send(message)).await,
        Ok(Ok(()))
    )
}

async fn close(socket: &mut Socket, code: CloseCode, reason: &'static str) {
    let frame = CloseFrame {
        code,
        reason: reason.into(),
    };
    send(socket, Message::Close(Some(frame))).await;
}
