use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use bytes::{BufMut, Bytes, BytesMut};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::sync::mpsc::{Receiver, Sender};
use tokio::time::{Instant, MissedTickBehavior, interval, sleep_until, timeout};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;

use crate::{API_KEY, AUDIO, GEMINI_URL, TALK_END};

const MODEL: &str = "models/gemini-4-live-translate";
const GEMINI_RATE: usize = 24000;
const TAIL: usize = GEMINI_RATE;
const CHUNK: Duration = Duration::from_millis(40);
const SILENCE: [u8; 1280] = [0; 1280];
const DRAIN_CHUNKS: usize = 75;
const IDLE_CLOSE: Duration = Duration::from_secs(90);
const CLOSE_TIMEOUT: Duration = Duration::from_secs(2);

pub enum Input {
    Audio(Bytes, Instant),
    End(Instant),
}

#[derive(Default)]
struct Turn {
    first_input: Option<Instant>,
    released: Option<Instant>,
    first_audio: Option<Instant>,
    delay_in: Duration,
    delay_out: Duration,
}

impl Turn {
    fn log(&self, language: &str, ended: Instant) {
        let (Some(first_input), Some(released)) = (self.first_input, self.released) else {
            return;
        };
        let Some(first_audio) = self.first_audio else {
            eprintln!("Gemini ({language}): no audio for a turn");
            return;
        };
        eprintln!(
            "Gemini ({language}): first audio {:.2} s after first input, ended {:.2} s after release, our delay in {} ms out {} ms",
            (first_audio - first_input).as_secs_f64(),
            (ended - released).as_secs_f64(),
            self.delay_in.as_millis(),
            self.delay_out.as_millis(),
        );
    }
}

pub async fn translate(language: &str, input: Receiver<Input>, to_phone: Sender<Bytes>) {
    if let Err(error) = run(language, input, to_phone).await {
        eprintln!("Gemini ({language}): {error}");
    }
}

async fn run(
    language: &str,
    mut input: Receiver<Input>,
    to_phone: Sender<Bytes>,
) -> Result<(), String> {
    let mut request = GEMINI_URL
        .into_client_request()
        .map_err(|e| e.to_string())?;
    request
        .headers_mut()
        .insert("x-goog-api-key", API_KEY.clone());
    let opening = Instant::now();
    let (socket, _) = connect_async(request).await.map_err(|e| e.to_string())?;
    let (mut gemini_in, mut gemini_out) = socket.split();
    gemini_in
        .send(text(setup(language)))
        .await
        .map_err(|e| e.to_string())?;
    loop {
        let reply = read(gemini_out.next().await)?;
        if reply.get("setupComplete").is_some() {
            break;
        }
    }
    eprintln!(
        "Gemini ({language}): opened in {} ms",
        opening.elapsed().as_millis()
    );
    let mut turn = Turn::default();
    let mut reply = Reply::default();
    let mut drain = 0;
    let mut idle_deadline = Instant::now() + IDLE_CLOSE;
    let mut ticker = interval(CHUNK);
    ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);
    loop {
        tokio::select! {
            biased;
            next = input.recv() => {
                let Some(next) = next else {
                    close(gemini_in).await;
                    return Ok(());
                };
                match next {
                    Input::Audio(pcm, at) => {
                        if turn.released.is_some() && turn.first_audio.is_none() {
                            turn.log(language, Instant::now());
                            turn = Turn::default();
                        }
                        turn.first_input.get_or_insert(at);
                        idle_deadline = Instant::now() + IDLE_CLOSE;
                        turn.released = None;
                        drain = 0;
                        reply.released = false;
                        gemini_in.send(audio_input(&pcm)).await.map_err(|e| e.to_string())?;
                        turn.delay_in = turn.delay_in.max(at.elapsed());
                    }
                    Input::End(at) => {
                        turn.released = Some(at);
                        drain = DRAIN_CHUNKS;
                    }
                }
            }
            _ = ticker.tick(), if drain > 0 => {
                drain -= 1;
                gemini_in.send(audio_input(&SILENCE)).await.map_err(|e| e.to_string())?;
                if drain == 0 {
                    reply.released = true;
                    let end = json!({"realtimeInput": {"audioStreamEnd": true}});
                    gemini_in.send(text(end)).await.map_err(|e| e.to_string())?;
                }
            }
            _ = sleep_until(idle_deadline) => {
                input.close();
                eprintln!("Gemini ({language}): closed after {} s idle", IDLE_CLOSE.as_secs());
                close(gemini_in).await;
                return Ok(());
            }
            message = gemini_out.next() => {
                let message = read(message)?;
                let Some(content) = message.get("serverContent") else { continue };
                let received = Instant::now();
                for pcm in audio_parts(content) {
                    let Some(ended) = reply.next(&pcm) else { continue };
                    turn.first_audio.get_or_insert(received);
                    if to_phone.send(audio_message(&pcm)).await.is_err() {
                        return Ok(());
                    }
                    turn.delay_out = turn.delay_out.max(received.elapsed());
                    if ended {
                        if to_phone.send(Bytes::from_static(&[TALK_END])).await.is_err() {
                            return Ok(());
                        }
                        turn.log(language, Instant::now());
                        turn = Turn::default();
                    }
                }
            }
        }
    }
}

async fn close(mut gemini_in: impl SinkExt<Message> + Unpin) {
    let frame = CloseFrame {
        code: CloseCode::Normal,
        reason: "".into(),
    };
    let _ = timeout(CLOSE_TIMEOUT, gemini_in.send(Message::Close(Some(frame)))).await;
}

fn setup(language: &str) -> Value {
    json!({"setup": {
        "model": MODEL,
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "translationConfig": {"targetLanguageCode": language},
        },
    }})
}

fn audio_input(pcm: &[u8]) -> Message {
    text(json!({"realtimeInput": {"audio": {
        "data": STANDARD.encode(pcm),
        "mimeType": "audio/pcm;rate=16000",
    }}}))
}

fn text(value: Value) -> Message {
    Message::text(value.to_string())
}

fn read<E: ToString>(reply: Option<Result<Message, E>>) -> Result<Value, String> {
    let reply = reply.ok_or("closed")?.map_err(|e| e.to_string())?;
    match reply {
        Message::Text(text) => serde_json::from_str(&text).map_err(|e| e.to_string()),
        Message::Binary(bytes) => serde_json::from_slice(&bytes).map_err(|e| e.to_string()),
        Message::Close(frame) => Err(format!("closed: {frame:?}")),
        _ => Ok(Value::Null),
    }
}

fn audio_parts(content: &Value) -> Vec<Vec<u8>> {
    let parts = content
        .pointer("/modelTurn/parts")
        .and_then(Value::as_array);
    parts
        .into_iter()
        .flatten()
        .filter_map(|part| part.pointer("/inlineData/data")?.as_str())
        .filter_map(|data| STANDARD.decode(data).ok())
        .collect()
}

fn audio_message(pcm: &[u8]) -> Bytes {
    let mut message = BytesMut::with_capacity(1 + pcm.len());
    message.put_u8(AUDIO);
    message.put_slice(pcm);
    message.freeze()
}

#[derive(Default)]
struct Reply {
    playing: bool,
    released: bool,
    quiet: usize,
}

impl Reply {
    fn next(&mut self, pcm: &[u8]) -> Option<bool> {
        let silent = pcm.iter().all(|&byte| byte == 0);
        if !self.playing {
            if silent {
                return None;
            }
            self.playing = true;
        }
        self.quiet = if silent {
            self.quiet + pcm.len() / 2
        } else {
            0
        };
        let ended = self.released && self.quiet >= TAIL;
        if ended {
            self.playing = false;
            self.quiet = 0;
        }
        Some(ended)
    }
}
