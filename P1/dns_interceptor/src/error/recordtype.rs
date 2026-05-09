use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct RecordTypeError;

impl fmt::Display for RecordTypeError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "unable to parse record type")
    }
}

impl Error for RecordTypeError {}
