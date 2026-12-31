use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use bytes::{BufMut, Bytes, BytesMut};
use tokio::sync::mpsc::{self, Receiver, Sender};
use tokio::time::{Duration, Instant, sleep_until};

use crate::translate::{Input, translate};
use crate::{AUDIO, FLOOR, HELLO, QUEUE_LENGTH, TALK_END, TALK_START};

const GEMINI_QUEUE_LENGTH: usize = 128;
const SAMPLE_RATE: f64 = 16000.0;
const FLOOR_TIMEOUT: Duration = Duration::from_secs(3);
const FREE: u8 = 0;
const TAKEN: u8 = 1;
const DENIED: u8 = 2;

type ConnectionId = u64;
type PersonId = [u8; 16];

pub enum Event {
    Joined(ConnectionId, Sender<Bytes>),
    Message(ConnectionId, Bytes, Instant),
    Left(ConnectionId),
}

struct Entry {
    events: Sender<Event>,
    connections: usize,
}

#[derive(Default)]
pub struct Sessions {
    entries: Mutex<HashMap<String, Entry>>,
    next_id: AtomicU64,
}

impl Sessions {
    pub async fn join(
        &self,
        session_id: &str,
        outgoing: Sender<Bytes>,
    ) -> (ConnectionId, Sender<Event>) {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let events = {
            let mut entries = self.entries.lock().unwrap();
            let entry = entries.entry(session_id.to_owned()).or_insert_with(|| {
                let (events, receiver) = mpsc::channel(QUEUE_LENGTH);
                tokio::spawn(run_session(session_id.to_owned(), receiver));
                Entry {
                    events,
                    connections: 0,
                }
            });
            entry.connections += 1;
            entry.events.clone()
        };
        let _ = events.send(Event::Joined(id, outgoing)).await;
        (id, events)
    }

    pub async fn leave(&self, session_id: &str, id: ConnectionId, events: &Sender<Event>) {
        let _ = events.send(Event::Left(id)).await;
        let mut entries = self.entries.lock().unwrap();
        if let Some(entry) = entries.get_mut(session_id) {
            entry.connections -= 1;
            if entry.connections == 0 {
                entries.remove(session_id);
            }
        }
    }
}

struct Connection {
    outgoing: Sender<Bytes>,
    person: Option<PersonId>,
    language: String,
    gemini: Option<Sender<Input>>,
    press: Option<Press>,
}

struct Press {
    start: Instant,
    samples: usize,
    lag: Duration,
    dropped: usize,
}

async fn run_session(session_id: String, mut events: Receiver<Event>) {
    let mut connections: HashMap<ConnectionId, Connection> = HashMap::new();
    let mut floor: Option<ConnectionId> = None;
    let mut floor_deadline = Instant::now();
    loop {
        let event = tokio::select! {
            event = events.recv() => event,
            _ = sleep_until(floor_deadline), if floor.is_some() => {
                let holder = floor.take().unwrap_or_default();
                eprintln!("{session_id}: connection {holder} sent no audio for {} s; floor released", FLOOR_TIMEOUT.as_secs());
                send(&mut connections, holder, Bytes::from_static(&[TALK_END]), Instant::now());
                tell_floor(&connections, holder, FREE);
                continue;
            }
        };
        let Some(event) = event else { break };
        match event {
            Event::Joined(id, outgoing) => {
                let connection = Connection {
                    outgoing,
                    person: None,
                    language: String::new(),
                    gemini: None,
                    press: None,
                };
                connections.insert(id, connection);
                eprintln!("{session_id}: connection {id} joined");
            }
            Event::Left(id) => {
                if floor == Some(id) {
                    floor = None;
                    send(
                        &mut connections,
                        id,
                        Bytes::from_static(&[TALK_END]),
                        Instant::now(),
                    );
                    tell_floor(&connections, id, FREE);
                }
                connections.remove(&id);
                eprintln!("{session_id}: connection {id} left");
            }
            Event::Message(id, bytes, at) => match bytes.first() {
                Some(&HELLO) => {
                    hello(&session_id, &mut connections, id, &bytes);
                    if floor.is_some_and(|holder| !connections.contains_key(&holder)) {
                        floor = None;
                        tell_floor(&connections, id, FREE);
                    }
                    if floor.is_some_and(|holder| holder != id) {
                        tell(&connections, id, TAKEN);
                    }
                    let speakers: Vec<ConnectionId> = connections.keys().copied().collect();
                    for speaker in speakers {
                        open_gemini(&mut connections, speaker);
                    }
                }
                Some(&TALK_START) => {
                    if let Some(holder) = floor.filter(|&holder| holder != id) {
                        eprintln!(
                            "{session_id}: connection {id} denied; connection {holder} is talking"
                        );
                        tell(&connections, id, DENIED);
                        continue;
                    }
                    if floor.is_none() && connections.get(&id).is_some_and(|c| c.person.is_some()) {
                        floor = Some(id);
                        tell_floor(&connections, id, TAKEN);
                    }
                    floor_deadline = at + FLOOR_TIMEOUT;
                    open_gemini(&mut connections, id);
                    send(&mut connections, id, bytes, at);
                }
                Some(&AUDIO) | Some(&TALK_END) if floor != Some(id) => {}
                Some(&AUDIO) => {
                    floor_deadline = at + FLOOR_TIMEOUT;
                    send(&mut connections, id, bytes, at);
                }
                Some(&TALK_END) => {
                    floor = None;
                    send(&mut connections, id, bytes, at);
                    tell_floor(&connections, id, FREE);
                }
                _ => send(&mut connections, id, bytes, at),
            },
        }
    }
}

fn tell(connections: &HashMap<ConnectionId, Connection>, id: ConnectionId, state: u8) {
    if let Some(connection) = connections.get(&id) {
        let _ = connection
            .outgoing
            .try_send(Bytes::copy_from_slice(&[FLOOR, state]));
    }
}

fn tell_floor(connections: &HashMap<ConnectionId, Connection>, holder: ConnectionId, state: u8) {
    for (&id, _) in connections
        .iter()
        .filter(|(id, connection)| **id != holder && connection.person.is_some())
    {
        tell(connections, id, state);
    }
}

fn hello(
    session_id: &str,
    connections: &mut HashMap<ConnectionId, Connection>,
    id: ConnectionId,
    bytes: &[u8],
) {
    let Some((person, language)) = parse_hello(bytes) else {
        eprintln!("{session_id}: connection {id} sent a bad HELLO");
        return;
    };
    let before = connections.len();
    connections.retain(|&other, connection| other == id || connection.person != Some(person));
    let replaced = before - connections.len();
    eprintln!("{session_id}: connection {id} speaks {language}, replaced {replaced}");
    if let Some(connection) = connections.get_mut(&id) {
        connection.person = Some(person);
        connection.language = language;
    }
}

fn parse_hello(bytes: &[u8]) -> Option<(PersonId, String)> {
    let (person, language) = bytes[1..].split_first_chunk::<16>()?;
    let valid = !language.is_empty() && language.iter().all(u8::is_ascii_graphic);
    valid.then(|| (*person, String::from_utf8_lossy(language).into_owned()))
}

fn open_gemini(connections: &mut HashMap<ConnectionId, Connection>, speaker: ConnectionId) {
    let Some(language) = connections
        .get(&speaker)
        .filter(|connection| connection.person.is_some())
        .map(|connection| connection.language.clone())
    else {
        return;
    };
    for (_, listener) in connections.iter_mut().filter(|(id, listener)| {
        **id != speaker && listener.person.is_some() && listener.language != language
    }) {
        if listener
            .gemini
            .as_ref()
            .is_some_and(|gemini| !gemini.is_closed())
        {
            continue;
        }
        let (to_gemini, input) = mpsc::channel(GEMINI_QUEUE_LENGTH);
        let target = listener.language.clone();
        let outgoing = listener.outgoing.clone();
        tokio::spawn(async move { translate(&target, input, outgoing).await });
        listener.gemini = Some(to_gemini);
    }
}

fn send(
    connections: &mut HashMap<ConnectionId, Connection>,
    speaker: ConnectionId,
    bytes: Bytes,
    at: Instant,
) {
    let Some(language) = connections
        .get(&speaker)
        .filter(|connection| connection.person.is_some())
        .map(|connection| connection.language.clone())
    else {
        if bytes.first() == Some(&TALK_START) {
            eprintln!("connection {speaker} pressed talk before HELLO; dropped");
        }
        return;
    };
    let mut dropped = 0;
    let mut listeners = 0;
    let mut passthrough = None;
    for (_, listener) in connections
        .iter()
        .filter(|(id, listener)| **id != speaker && listener.person.is_some())
    {
        listeners += 1;
        let sent = if listener.language == language {
            let message = passthrough.get_or_insert_with(|| match bytes.first() {
                Some(&AUDIO) => upsample(&bytes),
                _ => bytes.clone(),
            });
            listener.outgoing.try_send(message.clone()).is_ok()
        } else {
            let Some(gemini) = &listener.gemini else {
                dropped += 1;
                continue;
            };
            let input = match bytes.first() {
                Some(&AUDIO) => Input::Audio(bytes.slice(1..), at),
                Some(&TALK_END) => Input::End(at),
                _ => continue,
            };
            gemini.try_send(input).is_ok()
        };
        if !sent {
            dropped += 1;
        }
    }
    let Some(connection) = connections.get_mut(&speaker) else {
        return;
    };
    match bytes.first() {
        Some(&TALK_START) => {
            connection.press = Some(Press {
                start: at,
                samples: 0,
                lag: Duration::ZERO,
                dropped: 0,
            });
        }
        Some(&AUDIO) => {
            if let Some(press) = &mut connection.press {
                let expected =
                    press.start + Duration::from_secs_f64(press.samples as f64 / SAMPLE_RATE);
                press.lag = press.lag.max(at.saturating_duration_since(expected));
                press.samples += (bytes.len() - 1) / 2;
                press.dropped += dropped;
            }
        }
        Some(&TALK_END) => {
            if let Some(press) = connection.press.take() {
                eprintln!(
                    "connection {speaker} ({language}) pressed {:.2} s, sent {:.2} s of audio, worst lag {} ms, {} listeners, dropped {}",
                    (at - press.start).as_secs_f64(),
                    press.samples as f64 / SAMPLE_RATE,
                    press.lag.as_millis(),
                    listeners,
                    press.dropped + dropped,
                );
            }
        }
        _ => {}
    }
}

fn upsample(message: &[u8]) -> Bytes {
    let samples: Vec<i32> = message[1..]
        .as_chunks::<2>()
        .0
        .iter()
        .map(|&b| i16::from_le_bytes(b).into())
        .collect();
    let length = samples.len() * 3 / 2;
    let mut out = BytesMut::with_capacity(1 + length * 2);
    out.put_u8(AUDIO);
    for i in 0..length {
        let (index, thirds) = (i * 2 / 3, (i * 2 % 3) as i32);
        let a = samples[index];
        let b = samples.get(index + 1).copied().unwrap_or(a);
        out.put_i16_le((a + (b - a) * thirds / 3) as i16);
    }
    out.freeze()
}
