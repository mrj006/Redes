use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct CountryError(pub String);

impl fmt::Display for CountryError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "unable to parse country from the given alpha-2 code: {}", self.0)
    }
}

impl Error for CountryError {}

impl From<CountryError> for std::io::Error {
    fn from(e: CountryError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, e)
    }
}
