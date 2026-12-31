use std::future::Future;

use bytes::Bytes;
use tokio::sync::mpsc::{Sender, UnboundedReceiver};

pub struct Link {
    pub to_backend: Sender<Bytes>,
    pub from_backend: UnboundedReceiver<Bytes>,
}

pub trait Backend: Clone + Send + Sync + 'static {
    fn open(&self, session_id: &str) -> impl Future<Output = Option<Link>> + Send;
}
