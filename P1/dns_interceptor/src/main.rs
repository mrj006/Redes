use std::io::{Error, ErrorKind};
use std::net::SocketAddr;
use std::sync::Arc;

//use base64::{engine::general_purpose, Engine as _};
use tokio::io;
use tokio::net::UdpSocket;

use crate::dns::requests::handle_dns_request;
use crate::error::{log_error, log_info};
use crate::env::env::get_env;

mod dns;
mod error;
mod env;
mod models;
mod record;

const MSG_SIZE: usize = 1024;

#[tokio::main]
async fn main() {
    // This is implied by the singleton (static) pattern used in env, but print it
    // for completeness and done here to reduce coupling between env and error modules.
    log_info("Environment variables loaded successfully.".to_string());

    let port = match get_env("PORT") {
        Ok(port) => port,
        Err(e) => {
            log_error(Box::new(e));
            std::process::exit(1);
        }
    };

    let port: u16 = port.parse().unwrap_or_else(|_| {
        log_error(Box::new(Error::new(ErrorKind::Other, "Invalid PORT value!")));
        std::process::exit(1);
    });

    if let Err(e) = start_server(port).await {
        log_error(Box::new(e));
        std::process::exit(1);
    }
}

async fn start_server(port: u16) -> io::Result<()> {
    let socket = SocketAddr::from(([0, 0, 0, 0], port));
    let bound_udp_socket = UdpSocket::bind(socket).await?;
    let bound_udp_socket = Arc::new(bound_udp_socket);

    log_info(format!("DNS interceptor listening on port {}", port));

    loop {
        let mut buffer = [0u8; MSG_SIZE];
        let socket = bound_udp_socket.clone();
        let stream = socket.recv_from(&mut buffer).await;

        if let Ok((size, src)) = stream {
            let data = buffer[..size].to_vec();
            
            tokio::spawn(async move {
                handle_dns_request(data, src, socket).await.err().map(|e| log_error(Box::new(e)));
            });
        }
    }
}
