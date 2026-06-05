
use std::{time::SystemTime};
use chrono::{self, DateTime, Utc};

pub mod country;
pub mod http;
pub mod missingkey;
pub mod missingvar;


pub fn log_error(error: Box<dyn std::error::Error>) {
    let message = "E".to_string() + "\t" + &error.to_string();
    write_log(message, 2);
}

pub fn log_fatal(error: Box<dyn std::error::Error>) -> ! {
    let message = "F".to_string() + "\t" + &error.to_string();
    write_log(message, 2);
    panic!();
}

pub fn log_info(message: String) {
    let message = "I".to_string() + "\t" + &message;
    write_log(message, 1);
}

fn write_log(message: String, console: u8) {
    let timestamp = get_timestamp();
    let message = timestamp + "\t" + &message;
    
    match console {
        1 => println!("{}", message),
        _ => eprintln!("{}", message),
    }
}

fn get_timestamp() -> String {
    let timestamp: DateTime<Utc> = SystemTime::now().into();
    format!("{}", timestamp.format("%+"))
}
