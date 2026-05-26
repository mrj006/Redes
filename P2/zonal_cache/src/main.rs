//! Binario `zonal_cache`: punto de entrada del proxy/cache HTTP/HTTPS
//! del P2 de Redes.
//!
//! El binario sigue el estilo del P1 dns_interceptor: usa `#[tokio::main]`
//! como runtime async, lee las variables de entorno necesarias para
//! arrancar y, si todas son válidas, monta los servidores HTTP (Layer 5)
//! y HTTPS (Layer 8) en paralelo. El cache de disco (Layer 7) se añade
//! en una capa posterior.

use std::io::{Error, ErrorKind};
use std::sync::Arc;

use crate::domain_cache::DomainConfigCache;
use crate::env::env::get_env;
use crate::error::{log_error, log_info};
use crate::node_api::client::NodeApiClient;
use crate::server::state::{parse_origin_map, AppState};

mod auth;
mod domain_cache;
mod env;
mod error;
mod models;
mod node_api;
mod pattern;
mod policy;
mod server;

/// Punto de entrada del binario.
///
/// Pasos:
/// 1. Loggea que las variables de entorno se cargaron (el singleton de
///    `env` se inicializa de forma lazy en la primera llamada a
///    `get_env`).
/// 2. Lee y valida todas las env vars requeridas. Si falta alguna o no
///    parsea, loggea el error y sale con código 1.
/// 3. Construye `NodeApiClient` + `DomainConfigCache` + `AppState`.
/// 4. Arranca los servidores HTTP (`LISTEN_PORT_HTTP`) y HTTPS
///    (`LISTEN_PORT_HTTPS`) en paralelo con `try_join!`. Bloquea hasta
///    que uno falle o el proceso reciba una señal.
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
        log_error(Box::new(Error::new(
            ErrorKind::Other,
            "failed to install rustls CryptoProvider",
        )));
        std::process::exit(1);
    }

    log_info("Environment variables loaded successfully.".to_string());

    let zone_name = match get_env("ZONE_NAME") {
        Ok(zone) => zone,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let port_http = parse_port("LISTEN_PORT_HTTP");
    let port_https = parse_port("LISTEN_PORT_HTTPS");

    let node_api_base_url = match get_env("NODE_API_BASE_URL") {
        Ok(value) => value,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let node_api_key = match get_env("NODE_API_KEY") {
        Ok(value) => value,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let config_ttl_secs = match get_env("CONFIG_TTL_SECS") {
        Ok(value) => value.parse::<u64>().unwrap_or_else(|_| {
            log_error(Box::new(Error::new(
                ErrorKind::Other,
                "Invalid CONFIG_TTL_SECS value!",
            )));
            std::process::exit(1);
        }),
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let ui_login_url = match get_env("UI_LOGIN_URL") {
        Ok(value) => value,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let origin_map_raw = match get_env("ORIGIN_MAP") {
        Ok(value) => value,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };
    let origin_map = parse_origin_map(&origin_map_raw);

    // Variables de cookie son opcionales: tienen defaults razonables si
    // no están en el entorno. No usamos `get_env` (que falla si falta);
    // leemos `std::env::var` directo y caemos a default.
    let session_cookie_name = std::env::var("SESSION_COOKIE_NAME")
        .unwrap_or_else(|_| "zonal_session".to_string());
    let session_cookie_max_age_secs = std::env::var("SESSION_COOKIE_MAX_AGE_SECS")
        .ok()
        .and_then(|raw| raw.parse::<i64>().ok())
        .unwrap_or(3600);
    let session_cookie_secure = std::env::var("SESSION_COOKIE_SECURE")
        .map(|raw| raw.trim().eq_ignore_ascii_case("true"))
        .unwrap_or(false);

    // Rutas del certificado y la llave TLS para Layer 8 (HTTPS). Son
    // requeridas: el server arranca con HTTPS o no arranca. No hacemos
    // downgrade silencioso a HTTP-only si faltan.
    let tls_cert_path = match get_env("TLS_CERT_PATH") {
        Ok(value) => value,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let tls_key_path = match get_env("TLS_KEY_PATH") {
        Ok(value) => value,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let client = Arc::new(NodeApiClient::new(node_api_base_url, node_api_key));
    let cache = Arc::new(DomainConfigCache::new(client.clone(), config_ttl_secs));
    let state = AppState::new(
        client,
        cache,
        ui_login_url,
        origin_map,
        session_cookie_name,
        session_cookie_max_age_secs,
        session_cookie_secure,
    );

    log_info(format!(
        "zonal_cache listening on http://0.0.0.0:{} and https://0.0.0.0:{} (zone: '{}')",
        port_http, port_https, zone_name
    ));

    let http_server = server::start_server(port_http, state.clone());
    let https_server =
        server::start_server_https(port_https, state, tls_cert_path, tls_key_path);

    if let Err(error) = tokio::try_join!(http_server, https_server) {
        log_error(Box::new(error));
        std::process::exit(1);
    }
}

/// Helper que lee una variable de puerto desde el entorno y la parsea
/// a `u16`. Si falta o no parsea, loggea y termina el proceso.
fn parse_port(var_name: &str) -> u16 {
    let raw = match get_env(var_name) {
        Ok(value) => value,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    raw.parse::<u16>().unwrap_or_else(|_| {
        log_error(Box::new(Error::new(
            ErrorKind::Other,
            format!("Invalid {} value!", var_name),
        )));
        std::process::exit(1);
    })
}
