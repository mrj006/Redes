//! Módulo `error`: define los tipos de error del crate y los helpers de
//! logging que todos los demás módulos consumen.
//!
//! Los errores siguen el estilo del P1: un archivo por variante con
//! implementación manual de `Display` y `Error`. El logging vive en este
//! `mod.rs` porque su consumidor principal son los propios errores.

use std::time::SystemTime;
use chrono::{self, DateTime, Utc};

pub mod missingvar;


/// Imprime un error en stderr con prefijo "E" y timestamp ISO8601.
///
/// Recibe un `Box<dyn Error>` para aceptar cualquier tipo que implemente
/// `std::error::Error` sin que el caller tenga que conocer el tipo
/// concreto. Se usa desde `main.rs` y desde cualquier capa futura cuando
/// algo falla pero el proceso debe seguir vivo (o salir limpiamente con
/// `std::process::exit(1)` después de loggear).
pub fn log_error(error: Box<dyn std::error::Error>) {
    let message = "E".to_string() + "\t" + &error.to_string();
    write_log(message, 2);
}

/// Imprime un mensaje informativo en stdout con prefijo "I" y timestamp
/// ISO8601.
///
/// Para eventos normales del ciclo de vida (arranque, requests servidos,
/// refresh de config, etc.). No filtra por nivel — siempre imprime, igual
/// que el P1 dns_interceptor.
pub fn log_info(message: String) {
    let message = "I".to_string() + "\t" + &message;
    write_log(message, 1);
}

/// Función interna que escribe la línea final a la consola seleccionada.
///
/// Antepone el timestamp y manda a stdout (`console=1`) o stderr
/// (cualquier otro valor). Se mantiene privada para forzar el uso de
/// `log_info`/`log_error` desde el resto del crate, garantizando el
/// prefijo I/E.
fn write_log(message: String, console: u8) {
    let timestamp = get_timestamp();
    let message = timestamp + "\t" + &message;

    match console {
        1 => println!("{}", message),
        _ => eprintln!("{}", message),
    }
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
