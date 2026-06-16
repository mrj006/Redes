use std::net::Ipv4Addr;

use super::utils::{parse_cidr_or_mask_to_bits, dotted_subnet_to_bits};

pub fn handle_network_request(values: Vec<&[u8]>) -> String {
    let ip = match String::from_utf8(values[0].to_vec()) {
        Ok(ip) => ip,
        Err(_) => return "Invalid IP address provided!".to_string(),
    };

    let mask = match String::from_utf8(values[1].to_vec()) {
        Ok(mask) => mask,
        Err(_) => return "Invalid mask provided!".to_string(),
    };

    let mask_bits = match parse_cidr_or_mask_to_bits(&mask) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let ip_bits = match dotted_subnet_to_bits(&ip) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let network_bits = ip_bits & mask_bits;
    let network_address = Ipv4Addr::from_bits(network_bits);

    network_address.to_string()
}
