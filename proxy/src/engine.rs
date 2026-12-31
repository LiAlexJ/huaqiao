use std::time::Duration;

use bytes::Bytes;
use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc::UnboundedReceiver;
use tokio::time::timeout;
use tokio_tungstenite::connect_async_with_config;
use tokio_tungstenite::tungstenite::{Error, Message};

const ANSWER_TIMEOUT: Duration = Duration::from_secs(20);

pub async fn translate(
    engine: &str,
    direction: &str,
    mut speech: UnboundedReceiver<Bytes>,
    reply: impl Fn(&[u8]),
) -> Result<(), Error> {
    let url = format!("ws://{engine}/translate/ws");
    let (mut socket, _) = connect_async_with_config(url, None, true).await?;
    let settings = format!(
        r#"{{"direction":"{direction}","input_format":"s16le","input_sample_rate":16000,"input_channels":1,"tts":true}}"#
    );
    socket.send(Message::text(settings)).await?;
    let mut ready = false;
    let mut talking = true;
    loop {
        tokio::select! {
            pcm = speech.recv(), if ready && talking => match pcm {
                Some(pcm) => socket.send(Message::Binary(pcm)).await?,
                None => {
                    talking = false;
                    socket.send(Message::text(r#"{"eof":true}"#)).await?;
                }
            },
            message = timeout(ANSWER_TIMEOUT, socket.next()) => match message {
                Ok(Some(Ok(Message::Binary(pcm)))) => reply(&pcm),
                Ok(Some(Ok(Message::Text(event)))) => {
                    ready = true;
                    if event.contains(r#""event":"error""#) {
                        eprintln!("engine: {event}");
                    }
                }
                Ok(Some(Ok(Message::Close(_))) | None) => return Ok(()),
                Ok(Some(Ok(_))) => {}
                Ok(Some(Err(error))) => return Err(error),
                Err(_) => {
                    eprintln!("engine: no answer for {} seconds", ANSWER_TIMEOUT.as_secs());
                    return Ok(());
                }
            },
        }
    }
}
