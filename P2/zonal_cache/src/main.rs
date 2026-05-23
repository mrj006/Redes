//! Binario `zonal_cache`: punto de entrada del proxy/cache HTTP/HTTPS
//! del P2 de Redes.
//!
//! El binario sigue el estilo del P1 dns_interceptor: usa `#[tokio::main]`
//! como runtime async, lee las variables de entorno necesarias para
//! arrancar y, si todas son válidas, loggea un mensaje de boot. La lógica
//! real (servidor HTTP, cache de disco, autenticación, SSL termination,
//! cliente al Node.js API) se añade en capas posteriores.

use std::io::{Error, ErrorKind};

use crate::env::env::get_env;
use crate::error::{log_error, log_info};

mod domain_cache;
mod env;
mod error;
mod models;
mod node_api;
mod pattern;
mod policy;

/// Punto de entrada del binario.
///
/// Pasos:
/// 1. Loggea que las variables de entorno se cargaron (el singleton de
///    `env` se inicializa de forma lazy en la primera llamada a
///    `get_env`).
/// 2. Lee `ZONE_NAME`, `LISTEN_PORT_HTTP` y `LISTEN_PORT_HTTPS`. Si
///    falta alguna o no parsea a `u16`, loggea el error y sale con
///    código 1.
/// 3. Loggea el mensaje final de boot con la zona y los puertos.
///
/// Capas siguientes (servidor HTTP, cache, auth, etc.) se montarán
/// después de este boot block.
#[tokio::main]
async fn main() {
    // Implicito por el patron singleton (static) usado en env, pero lo imprimimos
    // por completitud y para reducir el acoplamiento entre los modulos env y error.
    log_info("Environment variables loaded successfully.".to_string());

    let zone_name = match get_env("ZONE_NAME") {
        Ok(zone) => zone,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let port_http = match get_env("LISTEN_PORT_HTTP") {
        Ok(port) => port,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let port_http: u16 = port_http.parse().unwrap_or_else(|_| {
        log_error(Box::new(Error::new(
            ErrorKind::Other,
            "Invalid LISTEN_PORT_HTTP value!",
        )));
        std::process::exit(1);
    });

    let port_https = match get_env("LISTEN_PORT_HTTPS") {
        Ok(port) => port,
        Err(error) => {
            log_error(Box::new(error));
            std::process::exit(1);
        }
    };

    let port_https: u16 = port_https.parse().unwrap_or_else(|_| {
        log_error(Box::new(Error::new(
            ErrorKind::Other,
            "Invalid LISTEN_PORT_HTTPS value!",
        )));
        std::process::exit(1);
    });

    log_info(format!(
        "zonal_cache booted in zone '{}' (HTTP:{}, HTTPS:{}) — Layer 1 skeleton, no runtime yet",
        zone_name, port_http, port_https
    ));
}
