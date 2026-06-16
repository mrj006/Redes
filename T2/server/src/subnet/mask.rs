use std::net::Ipv4Addr;

use super::utils::{parse_cidr_or_mask_to_bits};

pub fn handle_mask_request(values: Vec<&[u8]>) -> String {
    let mask = match String::from_utf8(values[0].to_vec()) {
        Ok(mask) => mask,
        Err(_) => return "Invalid mask provided!".to_string(),
    };

    let mask_bits = match parse_cidr_or_mask_to_bits(&mask) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    match mask.starts_with('/') {
        true => Ipv4Addr::from_bits(mask_bits).to_string(),
        false => format!("/{}", mask_bits.count_ones()),
    }
}
