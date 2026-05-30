//TODO de-couple http client
//separate node api client, will use client
//separate domain cache (potentially not required)
//appstate is potentially no required if "layers" are decoupled enough

use std::path::PathBuf;
use std::sync::Arc;

use crate::cache::DiskCache;
use crate::domain_cache::DomainConfigCache;
use crate::env::env::{get_env, get_env_or_default};
use crate::error::{generic_box_error, log_fatal, log_info};
use crate::node_api::client::NodeApiClient;
use crate::origin::OriginClient;
use crate::server::state::AppState;
use crate::utils::general::parse_env;

mod auth;
mod cache;
mod domain_cache;
mod env;
mod error;
mod jwt;
mod models;
mod node_api;
mod origin;
mod pattern;
mod policy;
mod server;
mod utils;

#[tokio::main]
async fn main() {
    // Instala el CryptoProvider de rustls (ring) a nivel de proceso antes
    // de cualquier operación TLS. Sin esto, rustls 0.23 hace panic en
    // tiempo de ejecución porque hay dos providers en el árbol de deps
    // (ring vía reqwest, aws_lc_rs vía axum-server) y no puede elegir solo.
    if rustls::crypto::ring::default_provider()
        .install_default()
        .is_err()
    {
        log_fatal(generic_box_error("Failed to install rustls crypto provider!".to_string()));
    }

    log_info("Environment variables loaded successfully.".to_string());

    let port_http = parse_env("LISTEN_PORT_HTTP").unwrap_or_else(|e| log_fatal(Box::new(e)));
    let port_https = parse_env("LISTEN_PORT_HTTPS").unwrap_or_else(|e| log_fatal(Box::new(e)));

    let zone_name = get_env("ZONE_NAME").unwrap_or_else(|e| log_fatal(Box::new(e)));
    let node_api_base_url = get_env("NODE_API_BASE_URL").unwrap_or_else(|e| log_fatal(Box::new(e)));
    let node_api_key = get_env("NODE_API_KEY").unwrap_or_else(|e| log_fatal(Box::new(e)));
    let config_ttl_secs = parse_env("CONFIG_TTL_SECS").unwrap_or_else(|e| log_fatal(Box::new(e)));
    let ui_login_url = get_env("UI_LOGIN_URL").unwrap_or_else(|e| log_fatal(Box::new(e)));
    let session_cookie_name = get_env_or_default("SESSION_COOKIE_NAME", "zonal_session");

    let cache_root_path = get_env("CACHE_ROOT_PATH").unwrap_or_else(|e| log_fatal(Box::new(e)));
    let cache_root_path = PathBuf::from(cache_root_path);

    // Rutas del certificado y la llave TLS para Layer 8 (HTTPS). Son
    // requeridas: el server arranca con HTTPS o no arranca. No hacemos
    // downgrade silencioso a HTTP-only si faltan.
    let tls_cert_path = get_env("TLS_CERT_PATH").unwrap_or_else(|e| log_fatal(Box::new(e)));
    let tls_key_path = get_env("TLS_KEY_PATH").unwrap_or_else(|e| log_fatal(Box::new(e)));

    //TODO: de-couple this
    let client = Arc::new(NodeApiClient::new(node_api_base_url, node_api_key));
    let cache = Arc::new(DomainConfigCache::new(client.clone(), config_ttl_secs));
    let origin_client = Arc::new(OriginClient::new());
    let disk_cache = Arc::new(DiskCache::new(cache_root_path));
    let state = AppState::new(
        client,
        cache,
        origin_client,
        disk_cache,
        ui_login_url,
        session_cookie_name,
    );

    log_info(format!(
        "zonal_cache listening on http://0.0.0.0:{} and https://0.0.0.0:{} (zone: '{}')",
        port_http, port_https, zone_name
    ));

    let http_server = server::start_server(port_http, state.clone());
    let https_server =
        server::start_server_https(port_https, state, tls_cert_path, tls_key_path);

    if let Err(error) = tokio::try_join!(http_server, https_server) {
        log_fatal(Box::new(error));
    }
}
