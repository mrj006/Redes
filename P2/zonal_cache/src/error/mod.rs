use std::time::SystemTime;
use chrono::{self, DateTime, Utc};

pub mod backend_error;
pub mod invalid_policy;
pub mod missingvar;

pub fn generic_box_error(message: String) -> Box<dyn std::error::Error> {
    Box::new(generic_error(message))
}

pub fn generic_error(message: String) -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::Other, message)
}

pub fn generic_transform_error<E: std::error::Error>(error: E) -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::Other, error.to_string())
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
