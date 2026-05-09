use std::str::FromStr;

use codes_iso_3166::part_1::CountryCode;
use serde::Deserialize;
use serde_with::{serde_as, DefaultOnNull};

use crate::error::geodata::GeoDataError;
use crate::error::roundtripdata::RoundTripDataError;
use crate::error::weightdata::WeightDataError;

// Limiting supported records types. Other shall be fwd' to external server
// Given the server's response is fwd' to the client w/o processing, there's
// no need to support other types
#[derive(Clone, Debug, Deserialize, PartialEq)]
pub enum StdRecordType {
    A,
    AAAA,
}

#[derive(Clone, Debug, Deserialize, PartialEq)]
pub enum CustomType {
    Regular,
    RoundTrip,
    Weight,
    Geo
}

#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct RoundTripData {
    pub country: String,
    pub latency: u32,
}

#[serde_as]
#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct CustomDataValue {
    pub regular: u32,
    #[serde_as(as = "DefaultOnNull")]
    pub round_trip: Vec<RoundTripData>,
    pub weight: u32,
    pub geo: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq)]
// #[serde(from = "CustomDataResponse")]
pub struct CustomData {
    pub data: String,
    pub values: CustomDataValue,
    pub healthy: bool,
}

impl CustomData {
    pub fn validate(&self, custom_type: &CustomType) -> Result<(), Box<dyn std::error::Error>> {
        match custom_type {
            CustomType::Regular => Ok(()),
            CustomType::RoundTrip => {
                if self.values.round_trip.is_empty() {
                    return Err(Box::new(RoundTripDataError));
                }
                Ok(())
            },
            CustomType::Weight => {
                if self.values.weight == 0 {
                    return Err(Box::new(WeightDataError));
                }
                Ok(())
            },
            CustomType::Geo => {
                if self.values.geo.is_empty() {
                    return Err(Box::new(GeoDataError));
                }
                let code = &self.values.geo.to_uppercase();
                CountryCode::from_str(code)?;
                Ok(())
            },
        }
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct Record {
    pub name: String,
    pub ttl: u32,
    pub class: u16,
    #[serde(alias="rtype")]
    pub record_type: StdRecordType,
    pub data: Vec<CustomData>,
    #[serde(alias="ctype")]
    pub custom_type: CustomType,
}

impl Record {
    pub fn validate(&self) -> Result<(), Box<dyn std::error::Error>> {
        for custom_data in &self.data {
            let ip = custom_data.data.parse::<std::net::IpAddr>()?;
            
            match &self.record_type {
                StdRecordType::A => {
                    if !ip.is_ipv4() {
                        return Err(Box::new(std::io::Error::new(std::io::ErrorKind::InvalidData, "Expected IPv4 address for A record!")));
                    }
                },
                StdRecordType::AAAA => {
                    if !ip.is_ipv6() {
                        return Err(Box::new(std::io::Error::new(std::io::ErrorKind::InvalidData, "Expected IPv6 address for AAAA record!")));
                    }
                },
            }

            custom_data.validate(&self.custom_type)?;
        }

        Ok(())
    }
}
