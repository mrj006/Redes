use std::collections::HashMap;
use std::net::IpAddr;
use std::str::FromStr;

use rand::distr::Distribution;
use rand::distr::weighted::WeightedIndex;
use rand::seq::{IndexedRandom, SliceRandom};

use crate::models::record::{CustomData, CustomType, Record};
use crate::record::record as Record_Singleton;
use crate::models::country::Country;

use super::http_client;

pub async fn handle_record(record: &Record, ip: IpAddr) -> Option<String> {
    if !record.validate().is_ok() { return None; }

    match record.custom_type {
        CustomType::Regular => select_round_robin(record),
        CustomType::RoundTrip => select_round_trip(record, ip).await,
        CustomType::Geo => select_geo(record, ip).await,
        CustomType::Weight => select_weighted(record),
    }
}

fn select_round_robin(record: &Record) -> Option<String> {
    let healthy_records = record.data.iter().filter(|d| d.healthy).cloned().collect::<Vec<CustomData>>();
    
    if healthy_records.is_empty() {
        return None;
    }
    
    let index = Record_Singleton::get(&record.name, healthy_records.len());
    Some(healthy_records[index].data.clone())
}

async fn select_round_trip(record: &Record, ip: IpAddr) -> Option<String> {
    let healthy_records = record.data.iter().filter(|d| d.healthy).cloned().collect::<Vec<CustomData>>();

    if healthy_records.is_empty() {
        return None;
    }

    // HashMap<CountryCode, (IP, RTT))
    let mut mapping: HashMap<String, (String, u32)> = HashMap::new();
    let mut countries: Vec<Country> = Vec::new();

    for custom_data in healthy_records {
        for round_trip_data in custom_data.values.round_trip {
            let country_code = round_trip_data.country;
            let latency = round_trip_data.latency;
            let ip = custom_data.data.clone();

            // We check if the key is already in the map, updating the tuple
            // if the new latency is better than the existing one. If the key
            // is not in the map, we insert it.
            mapping.entry(country_code.clone()).and_modify(|e| {
                if latency < e.1 {
                    *e = (ip.clone(), latency);
                }
            }).or_insert((ip.clone(), latency));

            countries.push(Country::from_str(&country_code).ok()?);
        }
    }

    let mapping = mapping.into_iter().map(|(k, v)| (k, v.0)).collect::<HashMap<String, String>>();
    let Ok(client_location) = http_client::get_ip_country_code(ip).await else { return select_random(mapping); };
    let client_country = Country::from_str(&client_location).ok()?;
    let closest_country = client_country.closest(&countries)?;
    let closest_country_code = closest_country.code.clone();
    
    mapping.get(&closest_country_code).cloned()
}

async fn select_geo(record: &Record, ip: IpAddr) -> Option<String> {
    let healthy_records = record.data.iter().filter(|d| d.healthy).cloned().collect::<Vec<CustomData>>();

    if healthy_records.is_empty() {
        return None;
    }
    
    let Ok(client_location) = http_client::get_ip_country_code(ip).await else { return Some(healthy_records.choose(&mut rand::rng()).unwrap().data.clone()); };
    
    let mut data = healthy_records.iter().filter(|r| match &r.values.geo {
        value => value == &client_location,
    }).cloned().collect::<Vec<CustomData>>();

    // Returning closest country if there isn't a exact match
    if data.is_empty() {
        let mapping: HashMap<String, String> = healthy_records.iter().map(|d| (d.values.geo.clone(), d.data.clone())).collect();
        let countries: Vec<Country> = healthy_records.iter().map(|d| Country::from_str(&d.values.geo).ok()).flatten().collect();
        let Ok(client_country) = Country::from_str(&client_location) else { return select_random(mapping); };
        let closest_country = client_country.closest(&countries)?;
        mapping.get(&closest_country.code).cloned()
    } else if data.len() == 1 {
        Some(data[0].data.clone())
    } else {
        data.shuffle(&mut rand::rng());
        Some(data[0].data.clone())
    }
}

fn select_weighted(record: &Record) -> Option<String> {
    let healthy_records = record.data.iter().filter(|d| d.healthy).cloned().collect::<Vec<CustomData>>();

    if healthy_records.is_empty() {
        return None;
    }

    let weights: Vec<u32> = healthy_records.iter().map(|d| {
        d.values.weight
    }).collect();

    let dist = WeightedIndex::new(&weights).ok()?;
    
    let mut rng = rand::rng();
    Some(healthy_records[dist.sample(&mut rng)].data.clone())
}

fn select_random(mapping: HashMap<String, String>) -> Option<String> {
    let mut rng = rand::rng();
    mapping.values().cloned().collect::<Vec<String>>().choose(&mut rng).cloned()
}