use std::net::Ipv4Addr;

use super::utils::{parse_cidr_or_mask_to_bits, dotted_subnet_to_bits};

pub fn handle_hosts_range_request(values: Vec<&[u8]>) -> String {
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

    let prefix_length = mask_bits.count_ones();

    if prefix_length == 32 {
        return ip;
    }

    if prefix_length == 31 {
        return String::from("No usable hosts in this subnet!");
    }

    let network_bits = ip_bits & mask_bits;
    let broadcast_bits = ip_bits & mask_bits | !mask_bits;
    let first_host = Ipv4Addr::from_bits(network_bits + 1);
    let last_host = Ipv4Addr::from_bits(broadcast_bits - 1);

    format!("{} - {}", first_host, last_host)
}

pub fn handle_hosts_count_request(values: Vec<&[u8]>) -> String {
    let mask = match String::from_utf8(values[0].to_vec()) {
        Ok(mask) => mask,
        Err(_) => return "Invalid mask provided!".to_string(),
    };

    let mask_bits = match parse_cidr_or_mask_to_bits(&mask) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let prefix_length = mask_bits.count_ones();

    if prefix_length == 32 {
        return 1.to_string();
    }

    if prefix_length == 31 {
        return String::from("No usable hosts in this subnet!");
    }

    let host_bits = !mask_bits;

    let count = (host_bits + 1).saturating_sub(2);
    
    count.to_string()
}

