use std::net::Ipv4Addr;

use super::utils::{parse_cidr_or_mask_to_bits, dotted_subnet_to_bits};

pub fn handle_broadcast_request(values: Vec<&[u8]>) -> String {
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

    let broadcast_bits = ip_bits & mask_bits | !mask_bits;
    let broadcast_address = Ipv4Addr::from_bits(broadcast_bits);

    broadcast_address.to_string()
}

#[cfg(test)]
mod tests {
    use super::handle_broadcast_request;

    fn call(ip: &str, mask: &str) -> String {
        let owned: Vec<Vec<u8>> = vec![ip.as_bytes().to_vec(), mask.as_bytes().to_vec()];
        handle_broadcast_request(owned.iter().map(|v| v.as_slice()).collect())
    }

    #[test]
    fn cidr_mask() {
        assert_eq!(call("10.8.2.5", "/29"), "10.8.2.7");
    }

    #[test]
    fn dotted_mask() {
        assert_eq!(call("172.16.0.56", "255.255.255.128"), "172.16.0.127");
    }

    #[test]
    fn slash32_returns_host() {
        assert_eq!(call("192.168.1.5", "/32"), "192.168.1.5");
    }

    #[test]
    fn slash8_network() {
        assert_eq!(call("10.0.0.1", "/8"), "10.255.255.255");
    }

    #[test]
    fn invalid_ip_returns_error() {
        let result = call("not.an.ip", "/24");
        assert!(result.contains("Invalid"));
    }
}
