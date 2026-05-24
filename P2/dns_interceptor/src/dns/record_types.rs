use std::collections::HashMap;
use std::net::IpAddr;
use std::str::FromStr;

use rand::seq::{IndexedRandom};

use crate::models::country::Country;

use super::http_client;

pub async fn handle_record(caches: HashMap<String, String>, ip: IpAddr) -> Option<String> {
    if caches.is_empty() { return None; }

    let ips: Vec<String> = caches.values().cloned().collect();

    let Ok(client_location) = http_client::get_ip_country_code(ip).await else {
        return select_random(ips);
    };

    let data: Vec<String> = caches.iter()
        .filter(|(geo, _)| geo == &&client_location)
        .map(|(_, data)| data.clone()).collect();

    if data.is_empty() {
        let countries: Vec<String> = caches.keys().cloned().collect();
        let countries: Vec<Country> = countries.iter().filter_map(|c| Country::from_str(c).ok()).collect();
        let Ok(client_country) = Country::from_str(&client_location) else { return select_random(ips); };
        let closest_country = client_country.closest(&countries)?;
        let closest_data = caches.get(&closest_country.code)?;
        Some(closest_data.clone())
    } else if data.len() == 1 {
        Some(data[0].clone())
    } else {
        select_random(ips)
    }
}

// Edge case when source IP location cannot be determined or there are multiple caches in the same location
fn select_random(ips: Vec<String>) -> Option<String> {
    let mut rng = rand::rng();
    ips.choose(&mut rng).cloned()
}