mod env;
mod errors;
mod functions;
mod models;
mod server;

use crate::env::parse_env_or_default;

#[tokio::main]
async fn main() {
    let port: u16 = parse_env_or_default("PORT", 9666);

    server::start_server(port).await;
}
