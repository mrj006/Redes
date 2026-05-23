//! Módulo `error`: define los tipos de error del crate y los helpers de
//! logging que todos los demás módulos consumen.
//!
//! Los errores siguen el estilo del P1: un archivo por variante con
//! implementación manual de `Display` y `Error`. El logging vive en este
//! `mod.rs` porque su consumidor principal son los propios errores.

use std::time::SystemTime;
use chrono::{self, DateTime, Utc};

pub mod domain_not_found;
pub mod invalid_policy;
pub mod missingvar;
pub mod node_api_unreachable;


/// Imprime un error en stderr con prefijo "E" y timestamp ISO8601.
///
/// Recibe un `Box<dyn Error>` para aceptar cualquier tipo que implemente
/// `std::error::Error` sin que el caller tenga que conocer el tipo
/// concreto. Se usa desde `main.rs` y desde cualquier capa futura cuando
/// algo falla pero el proceso debe seguir vivo (o salir limpiamente con
/// `std::process::exit(1)` después de loggear).
pub fn log_error(error: Box<dyn std::error::Error>) {
    let message = format!("E\t{}", error);
    write_stderr(message);
}

/// Imprime un mensaje informativo en stdout con prefijo "I" y timestamp
/// ISO8601.
///
/// Para eventos normales del ciclo de vida (arranque, requests servidos,
/// refresh de config, etc.). No filtra por nivel — siempre imprime, igual
/// que el P1 dns_interceptor.
pub fn log_info(message: String) {
    let message = format!("I\t{}", message);
    write_stdout(message);
}

/// Función interna que escribe una línea a stdout con timestamp ISO8601.
///
/// Privada para forzar el uso de `log_info` desde el resto del crate, lo
/// cual garantiza el prefijo "I".
fn write_stdout(message: String) {
    let timestamp = get_timestamp();
    println!("{}\t{}", timestamp, message);
}

/// Función interna que escribe una línea a stderr con timestamp ISO8601.
///
/// Privada para forzar el uso de `log_error` desde el resto del crate, lo
/// cual garantiza el prefijo "E".
fn write_stderr(message: String) {
    let timestamp = get_timestamp();
    eprintln!("{}\t{}", timestamp, message);
}

/// Devuelve el timestamp actual en formato ISO8601 (`%+`).
///
/// Aislada como función propia para que sea fácil mockear en tests si
/// llegara a hacer falta, y para que el formato del log sea uniforme
/// entre todas las llamadas.
fn get_timestamp() -> String {
    let timestamp: DateTime<Utc> = SystemTime::now().into();
    format!("{}", timestamp.format("%+"))
}
