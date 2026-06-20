use std::io::Result;
use std::net::SocketAddr;

use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};

use crate::errors::{log_fatal, log_info};

use super::routes::handle_route;

pub async fn start_server(port: u16) {
    let address = SocketAddr::from(([0, 0, 0, 0], port));

    let listener = match TcpListener::bind(address).await {
        Ok(listener) => listener,
        Err(e) => log_fatal(Box::new(e)),
    };

    log_info(format!("Listening on port {}", port));

    loop {
        let stream = listener.accept().await;

        if let Ok((stream, _)) = stream {
            tokio::spawn(async move {
                let _ = handle_requests(stream).await;
            });
        }
    }
}

async fn handle_requests(mut req: TcpStream) -> Result<()> {
    let (reader, mut writer) = req.split();
    let mut reader = BufReader::new(reader);
    let mut buf = String::new();
    reader.read_line(&mut buf).await?;

    let response = handle_route(buf.trim().to_string())?;
    writer.write_all(response.as_bytes()).await?;

    Ok(())
}
