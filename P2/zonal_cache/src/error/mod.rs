//! Módulo `error`: define los tipos de error del crate y los helpers de
//! logging que todos los demás módulos consumen.
//!
//! Los errores siguen el estilo del P1: un archivo por variante con
//! implementación manual de `Display` y `Error`. El logging vive en este
//! `mod.rs` porque su consumidor principal son los propios errores.

use std::time::SystemTime;
use chrono::{self, DateTime, Utc};

pub mod backend_error;
pub mod invalid_policy;
pub mod missingvar;

pub fn generic_error(message: String) -> Box<dyn std::error::Error> {
    Box::new(std::io::Error::new(std::io::ErrorKind::Other, message))
}

pub fn log_fatal(error: Box<dyn std::error::Error>) -> ! {
    let message = format!("F\t{}", error);
    write_stderr(message);
    std::process::exit(1);
}

pub fn log_error(error: Box<dyn std::error::Error>) {
    let message = format!("E\t{}", error);
    write_stderr(message);
}

pub fn log_info(message: String) {
    let message = format!("I\t{}", message);
    write_stdout(message);
}

fn write_stdout(message: String) {
    let timestamp = get_timestamp();
    println!("{}\t{}", timestamp, message);
}

fn write_stderr(message: String) {
    let timestamp = get_timestamp();
    eprintln!("{}\t{}", timestamp, message);
}

fn get_timestamp() -> String {
    let timestamp: DateTime<Utc> = SystemTime::now().into();
    format!("{}", timestamp.format("%+"))
}
