use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct HTTPError(pub String);

impl fmt::Display for HTTPError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "HTTP error: {}", self.0)
    }
}

impl Error for HTTPError {}

impl From<HTTPError> for std::io::Error {
    fn from(e: HTTPError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, e)
    }
}
