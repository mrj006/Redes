use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct MissingKeyError(pub String);

impl fmt::Display for MissingKeyError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "key not set: {}", self.0)
    }
}

impl Error for MissingKeyError {}

impl From<MissingKeyError> for std::io::Error {
    fn from(e: MissingKeyError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, e)
    }
}
