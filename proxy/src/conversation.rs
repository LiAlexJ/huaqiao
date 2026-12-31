use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex};

use bytes::{BufMut, Bytes, BytesMut};
use tokio::net::TcpStream;
use tokio::sync::mpsc::{self, Receiver, UnboundedSender};
use tokio::sync::{Mutex as AsyncMutex, Notify};

use crate::backend::{Backend, Link};
use crate::engine;

const TALK_START: u8 = 1;
const AUDIO: u8 = 2;
const TALK_END: u8 = 3;
const HELLO: u8 = 4;
const FLOOR: u8 = 5;

const FLOOR_FREE: Bytes = Bytes::from_static(&[FLOOR, 0]);
const FLOOR_TAKEN: Bytes = Bytes::from_static(&[FLOOR, 1]);
const FLOOR_DENIED: Bytes = Bytes::from_static(&[FLOOR, 2]);
const REPLY_END: Bytes = Bytes::from_static(&[TALK_END]);

const HELLO_BYTES: usize = 26;
const AUDIO_HEADER: usize = 5;
const PEOPLE: usize = 2;
const PHONE_QUEUE: usize = 64;
const REPLAY_MESSAGES: usize = 256;

type PersonId = [u8; 16];

#[derive(Clone)]
pub struct Conversations {
    engine: Arc<str>,
    rooms: Arc<Mutex<HashMap<String, Room>>>,
    talked: Arc<Notify>,
}

#[derive(Default)]
struct Room {
    people: Vec<Person>,
    speaker: Option<PersonId>,
}

struct Person {
    id: PersonId,
    chinese: bool,
    phone: Option<UnboundedSender<Bytes>>,
    connection: u32,
    seq: u32,
    replay: VecDeque<(u32, Bytes)>,
    replies: usize,
    reply: Arc<AsyncMutex<()>>,
}

struct Hello {
    person: PersonId,
    chinese: bool,
    last_seq: u32,
}

struct Turn {
    listener: PersonId,
    direction: &'static str,
    reply: Arc<AsyncMutex<()>>,
}

impl Backend for Conversations {
    async fn open(&self, session_id: &str) -> Option<Link> {
        TcpStream::connect(&*self.engine).await.ok()?;
        let (to_backend, from_phone) = mpsc::channel(PHONE_QUEUE);
        let (to_phone, from_backend) = mpsc::unbounded_channel();
        tokio::spawn(
            self.clone()
                .serve(session_id.to_owned(), from_phone, to_phone),
        );
        Some(Link {
            to_backend,
            from_backend,
        })
    }
}

impl Conversations {
    pub fn new(engine: &str) -> Self {
        Self {
            engine: engine.into(),
            rooms: Arc::default(),
            talked: Arc::default(),
        }
    }

    pub async fn talked(&self) {
        self.talked.notified().await;
    }

    async fn serve(
        self,
        session_id: String,
        mut from_phone: Receiver<Bytes>,
        to_phone: UnboundedSender<Bytes>,
    ) {
        let Some(hello) = from_phone
            .recv()
            .await
            .and_then(|bytes| Hello::parse(&bytes))
        else {
            return;
        };
        let me = hello.person;
        let Some(connection) = self.join(&session_id, hello, to_phone) else {
            return;
        };
        let mut speech = None;
        while let Some(message) = from_phone.recv().await {
            match message[0] {
                TALK_START => speech = self.start_turn(&session_id, me),
                AUDIO if message.len() > AUDIO_HEADER => {
                    if let Some(speech) = &speech {
                        let _ = speech.send(message.slice(AUDIO_HEADER..));
                    }
                }
                TALK_END => {
                    speech = None;
                    self.in_room(&session_id, |room| room.release_floor(me));
                }
                _ => {}
            }
        }
        self.leave(&session_id, me, connection);
    }

    fn in_room<T>(&self, session_id: &str, action: impl FnOnce(&mut Room) -> T) -> Option<T> {
        self.rooms.lock().unwrap().get_mut(session_id).map(action)
    }

    fn join(&self, session_id: &str, hello: Hello, phone: UnboundedSender<Bytes>) -> Option<u32> {
        let mut rooms = self.rooms.lock().unwrap();
        rooms
            .entry(session_id.to_owned())
            .or_default()
            .join(hello, phone)
    }

    fn leave(&self, session_id: &str, me: PersonId, connection: u32) {
        let mut rooms = self.rooms.lock().unwrap();
        if let Some(room) = rooms.get_mut(session_id) {
            room.leave(me, connection);
            if room.people.iter().all(|person| person.phone.is_none()) {
                rooms.remove(session_id);
            }
        }
    }

    fn start_turn(&self, session_id: &str, me: PersonId) -> Option<UnboundedSender<Bytes>> {
        self.talked.notify_one();
        let turn = self.in_room(session_id, |room| room.take_floor(me))??;
        let (speech, from_speaker) = mpsc::unbounded_channel();
        let conversations = self.clone();
        let session_id = session_id.to_owned();
        tokio::spawn(async move {
            let _one_reply_at_a_time = turn.reply.lock().await;
            let reply = |pcm: &[u8]| {
                conversations.in_room(&session_id, |room| room.play(turn.listener, pcm));
            };
            let engine = &conversations.engine;
            if let Err(error) = engine::translate(engine, turn.direction, from_speaker, reply).await
            {
                eprintln!("{session_id}: engine failed: {error}");
            }
            conversations.in_room(&session_id, |room| room.end_reply(turn.listener));
        });
        Some(speech)
    }
}

impl Room {
    fn join(&mut self, hello: Hello, phone: UnboundedSender<Bytes>) -> Option<u32> {
        let id = hello.person;
        self.release_floor(id);
        if self.person(id).is_none() {
            if self.people.len() == PEOPLE {
                self.people.retain(|person| person.phone.is_some());
            }
            if self.people.len() == PEOPLE {
                return None;
            }
            self.people.push(Person::new(&hello));
        }
        let partner_talking = self.speaker.is_some();
        let person = self.person(id)?;
        person.chinese = hello.chinese;
        person.phone = Some(phone);
        person.connection += 1;
        for (seq, message) in &person.replay {
            if *seq > hello.last_seq {
                person.send(message.clone());
            }
        }
        if partner_talking || person.replies > 0 {
            person.send(FLOOR_TAKEN);
        }
        Some(person.connection)
    }

    fn leave(&mut self, me: PersonId, connection: u32) {
        let Some(person) = self.person(me) else {
            return;
        };
        if person.connection == connection {
            person.phone = None;
            self.release_floor(me);
        }
    }

    fn take_floor(&mut self, me: PersonId) -> Option<Turn> {
        if self.speaker.is_some_and(|speaker| speaker != me) {
            self.send(me, FLOOR_DENIED);
            return None;
        }
        self.speaker = Some(me);
        let chinese = self.person(me)?.chinese;
        let listener = self.people.iter_mut().find(|person| person.id != me)?;
        listener.send(FLOOR_TAKEN);
        if listener.chinese == chinese {
            return None;
        }
        listener.replies += 1;
        Some(Turn {
            listener: listener.id,
            direction: if chinese { "zh-en" } else { "en-zh" },
            reply: listener.reply.clone(),
        })
    }

    fn release_floor(&mut self, me: PersonId) {
        if self.speaker != Some(me) {
            return;
        }
        self.speaker = None;
        for person in &self.people {
            if person.id != me && person.replies == 0 {
                person.send(FLOOR_FREE);
            }
        }
    }

    fn end_reply(&mut self, listener: PersonId) {
        let talking = self.speaker.is_some();
        let Some(person) = self.person(listener) else {
            return;
        };
        person.replies = person.replies.saturating_sub(1);
        person.send(REPLY_END);
        if person.replies == 0 && !talking {
            person.send(FLOOR_FREE);
        }
    }

    fn play(&mut self, listener: PersonId, pcm: &[u8]) {
        if let Some(person) = self.person(listener) {
            person.play(pcm);
        }
    }

    fn send(&mut self, id: PersonId, message: Bytes) {
        if let Some(person) = self.person(id) {
            person.send(message);
        }
    }

    fn person(&mut self, id: PersonId) -> Option<&mut Person> {
        self.people.iter_mut().find(|person| person.id == id)
    }
}

impl Person {
    fn new(hello: &Hello) -> Self {
        Self {
            id: hello.person,
            chinese: hello.chinese,
            phone: None,
            connection: 0,
            seq: hello.last_seq,
            replay: VecDeque::new(),
            replies: 0,
            reply: Arc::default(),
        }
    }

    fn play(&mut self, pcm: &[u8]) {
        self.seq += 1;
        let mut message = BytesMut::with_capacity(AUDIO_HEADER + pcm.len());
        message.put_u8(AUDIO);
        message.put_u32(self.seq);
        message.put_slice(pcm);
        let message = message.freeze();
        if self.replay.len() == REPLAY_MESSAGES {
            self.replay.pop_front();
        }
        self.replay.push_back((self.seq, message.clone()));
        self.send(message);
    }

    fn send(&self, message: Bytes) {
        if let Some(phone) = &self.phone {
            let _ = phone.send(message);
        }
    }
}

impl Hello {
    fn parse(message: &[u8]) -> Option<Self> {
        let message: &[u8; HELLO_BYTES] = message.try_into().ok()?;
        if message[0] != HELLO {
            return None;
        }
        Some(Self {
            person: message[1..17].try_into().ok()?,
            chinese: match &message[17..19] {
                b"zh" => true,
                b"en" => false,
                _ => return None,
            },
            last_seq: u32::from_be_bytes(message[22..].try_into().ok()?),
        })
    }
}
