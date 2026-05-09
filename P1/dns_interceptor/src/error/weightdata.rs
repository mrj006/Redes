use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct WeightDataError;

impl fmt::Display for WeightDataError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "unable to parse weight data for record")
    }
}

impl Error for WeightDataError {}
