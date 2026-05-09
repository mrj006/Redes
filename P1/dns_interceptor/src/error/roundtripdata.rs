use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct RoundTripDataError;

impl fmt::Display for RoundTripDataError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "unable to parse round trip data for record")
    }
}

impl Error for RoundTripDataError {}
