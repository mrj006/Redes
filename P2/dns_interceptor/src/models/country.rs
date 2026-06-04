use keshvar::{Alpha2};
use std::str::FromStr;
use rapidgeo_distance::{LngLat, geodesic::haversine};
use serde::Deserialize;

use crate::error::country::CountryError;

#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct Country {
    pub code: String,
    pub latitude: f64,
    pub longitude: f64,
}

impl Country {
    pub fn distance_to(&self, other: &Country) -> f64 {
        let from = LngLat::new_deg(self.longitude, self.latitude);
        let to = LngLat::new_deg(other.longitude, other.latitude);
        haversine(from, to)
    }

    pub fn closest<'a>(&self, countries: &'a [Country]) -> Option<&'a Country> {
        countries.iter().min_by(|a, b| {
            self.distance_to(a)
                .partial_cmp(&self.distance_to(b))
                .unwrap_or(std::cmp::Ordering::Equal)
        })
    }
}

impl FromStr for Country {
    type Err = CountryError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let code = Alpha2::try_from(s).map_err(|_| CountryError(s.to_string()))?;
        let keshvar_country = code.to_country();
        let geo = keshvar_country.geo();
        
        Ok(Country {
            code: s.to_uppercase(),
            latitude: geo.latitude(),
            longitude: geo.longitude(),
        })
    }
}