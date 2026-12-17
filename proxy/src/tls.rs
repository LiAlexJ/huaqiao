use std::sync::Arc;

use futures_util::StreamExt;
use rustls_acme::caches::DirCache;
use rustls_acme::futures_rustls::LazyConfigAcceptor;
use rustls_acme::futures_rustls::rustls::ServerConfig;
use rustls_acme::futures_rustls::rustls::server::Acceptor;
use rustls_acme::{AcmeConfig, is_tls_alpn_challenge};
use tokio::net::TcpStream;
use tokio_util::compat::{FuturesAsyncReadCompatExt, TokioAsyncReadCompatExt};

use crate::connection::Io;

const CERT_DIR: &str = "certs";

#[derive(Clone)]
pub struct Tls {
    challenge: Arc<ServerConfig>,
    normal: Arc<ServerConfig>,
}

impl Tls {
    pub fn start(domain: &str) -> Tls {
        let mut certificates = AcmeConfig::new([domain])
            .cache(DirCache::new(CERT_DIR))
            .directory_lets_encrypt(true)
            .state();
        let tls = Tls {
            challenge: certificates.challenge_rustls_config(),
            normal: certificates.default_rustls_config(),
        };
        tokio::spawn(async move {
            while let Some(event) = certificates.next().await {
                match event {
                    Ok(ok) => println!("Certificate: {ok:?}"),
                    Err(err) => eprintln!("Certificate error: {err}"),
                }
            }
        });
        tls
    }

    pub async fn accept(&self, tcp: TcpStream) -> Option<impl Io + use<>> {
        let start = LazyConfigAcceptor::new(Acceptor::default(), tcp.compat())
            .await
            .ok()?;
        if is_tls_alpn_challenge(&start.client_hello()) {
            let _ = start.into_stream(self.challenge.clone()).await;
            return None;
        }
        let stream = start.into_stream(self.normal.clone()).await.ok()?;
        Some(stream.compat())
    }
}
