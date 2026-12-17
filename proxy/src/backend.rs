use std::future::Future;

use bytes::Bytes;
use tokio::sync::mpsc::{Receiver, Sender};

pub struct Link {
    pub to_backend: Sender<Bytes>,
    pub from_backend: Receiver<Bytes>,
}

pub trait Backend: Clone + Send + Sync + 'static {
    fn open(&self, session_id: &str) -> impl Future<Output = Option<Link>> + Send;
}
