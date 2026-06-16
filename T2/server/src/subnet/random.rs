use std::net::Ipv4Addr;

use rand::rng;
use rand::seq::SliceRandom;

use super::utils::{parse_cidr_or_mask_to_bits, dotted_subnet_to_bits};

pub fn handle_random_subnets_request(values: Vec<&[u8]>) -> String {
    let ip = match String::from_utf8(values[0].to_vec()) {
        Ok(ip) => ip,
        Err(_) => return "Invalid IP address provided!".to_string(),
    };

    let mask = match String::from_utf8(values[1].to_vec()) {
        Ok(mask) => mask,
        Err(_) => return "Invalid mask provided!".to_string(),
    };

    let subnet_count = match String::from_utf8(values[2].to_vec()) {
        Ok(count) => count,
        Err(_) => return "Invalid subnet count provided!".to_string(),
    };

    let subnet_mask = match String::from_utf8(values[3].to_vec()) {
        Ok(size) => size,
        Err(_) => return "Invalid subnet mask provided!".to_string(),
    };

    let subnet_mask_bits = match parse_cidr_or_mask_to_bits(&subnet_mask) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let subnet_count = match subnet_count.parse::<u32>() {
        Ok(count) => count,
        Err(_) => return "Invalid subnet count provided!".to_string(),
    };

    let mask_bits = match parse_cidr_or_mask_to_bits(&mask) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let ip_bits = match dotted_subnet_to_bits(&ip) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    if subnet_count == 0 {
        return String::from("Subnet count must be greater than zero!");
    }

    let prefix_length = mask_bits.count_ones();

    if prefix_length == 32 {
        return String::from("Cannot subnet from a single host!");
    }

    if prefix_length == 31 {
        return String::from("No usable hosts in this subnet!");
    }

    if prefix_length == 30 {
        return String::from("Cannot subnet this network!");
    }

    let subnet_prefix_length = subnet_mask_bits.count_ones();

    if subnet_prefix_length == 31 {
        return String::from("No usable hosts in this subnet!");
    }

    if subnet_prefix_length <= prefix_length {
        return String::from("Subnet mask must be larger than the original mask!");
    }

    let network_size = (!mask_bits).saturating_add(1);
    let subnet_size = (!subnet_mask_bits).saturating_add(1);
    let max_subnet_count = network_size / subnet_size;

    if subnet_count > max_subnet_count {
        return format!("Cannot create {} subnets with the given subnet mask! Maximum possible is {}", subnet_count, max_subnet_count);
    }

    let mut available_subnets = (0..max_subnet_count).collect::<Vec<u32>>();
    let mut rng = rng();
    available_subnets.shuffle(&mut rng);

    let mut subnets = Vec::new();

    for i in available_subnets.into_iter().take(subnet_count as usize) {
        let subnet_bits = (ip_bits & mask_bits) | (i * subnet_size);
        let subnet_ip = Ipv4Addr::from_bits(subnet_bits);
        subnets.push(format!("{}/{}", subnet_ip, subnet_prefix_length));
    }

    subnets.join("\n")
}
