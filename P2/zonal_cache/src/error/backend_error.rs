use std::fmt;

//TODO: may not be required if we pull the data directly (without caching) from the source, if the domain is not in Firebase
#[derive(Debug)]
pub enum BackendError {
    DomainNotFound(String),
    Unreachable(String),
}

impl fmt::Display for BackendError {
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        match self {
            BackendError::DomainNotFound(domain) => {
                write!(formatter, "domain not found: {}", domain)
            }
            BackendError::Unreachable(detail) => {
                write!(formatter, "Node API unreachable: {}", detail)
            }
        }
    }
}

impl std::error::Error for BackendError {}
