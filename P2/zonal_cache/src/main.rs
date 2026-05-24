//! Binario `zonal_cache`: punto de entrada del proxy/cache HTTP/HTTPS
//! del P2 de Redes.
//!
//! El binario sigue el estilo del P1 dns_interceptor: usa `#[tokio::main]`
//! como runtime async, lee las variables de entorno necesarias para
//! arrancar y, si todas son válidas, monta el servidor HTTP de Layer 5.
//! HTTPS (Layer 8), cache de disco (Layer 7) y autenticación dedicada
//! (Layer 6) se añaden en capas posteriores.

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
/// 4. Arranca el servidor HTTP en `LISTEN_PORT_HTTP`. Bloquea hasta que
///    el proceso reciba una señal.
#[tokio::main]
async fn main() {
    log_info("Environment variables loaded successfully.".to_string());

    let zone_name = match get_env("ZONE_NAME") {
        Ok(zone) => zone,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let port_http = parse_port("LISTEN_PORT_HTTP");
    let _port_https = parse_port("LISTEN_PORT_HTTPS"); // Validado; usado en Layer 8.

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
        "zonal_cache listening on http://0.0.0.0:{} (zone: '{}')",
        port_http, zone_name
    ));

    if let Err(error) = server::start_server(port_http, state).await {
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
