use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct InvalidPolicyError(pub String);

impl fmt::Display for InvalidPolicyError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "unknown replacement policy: {}", self.0)
    }
}

impl Error for InvalidPolicyError {}

impl From<InvalidPolicyError> for std::io::Error {
    fn from(error: InvalidPolicyError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, error)
    }
}
