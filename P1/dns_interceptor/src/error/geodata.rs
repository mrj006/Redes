use std::{error::Error, fmt};

#[derive(Debug, Clone)]
pub struct GeoDataError;

impl fmt::Display for GeoDataError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "unable to parse geo data for record")
    }
}

impl Error for GeoDataError {}
