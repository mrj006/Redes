use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct MissingVarError(pub String);

impl fmt::Display for MissingVarError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "environment variable not set: {}", self.0)
    }
}

impl Error for MissingVarError {}

impl From<MissingVarError> for std::io::Error {
    /// Envuelve el `MissingVarError` dentro de un `io::Error` con
    /// `ErrorKind::Other`, preservando el mensaje original.
    fn from(error: MissingVarError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, error)
    }
}
