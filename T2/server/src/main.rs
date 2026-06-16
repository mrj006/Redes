mod env;
mod errors;
mod models;
mod server;
mod subnet;

use crate::env::env::parse_env_or_default;

#[tokio::main]
async fn main() {
    let port: u16 = parse_env_or_default("PORT", 9666);

    server::server::start_server(port).await;
}
