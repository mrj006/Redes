use std::net::Ipv4Addr;

use super::utils::{dotted_subnet_to_bits, parse_cidr_or_mask_to_bits};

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

#[cfg(test)]
mod tests {
    use super::handle_network_request;

    fn call(ip: &str, mask: &str) -> String {
        let owned: Vec<Vec<u8>> = vec![ip.as_bytes().to_vec(), mask.as_bytes().to_vec()];
        handle_network_request(owned.iter().map(|v| v.as_slice()).collect())
    }

    #[test]
    fn cidr_mask() {
        assert_eq!(call("10.8.2.5", "/29"), "10.8.2.0");
    }

    #[test]
    fn dotted_mask() {
        assert_eq!(call("172.16.0.56", "255.255.255.128"), "172.16.0.0");
    }

    #[test]
    fn host_in_class_b() {
        assert_eq!(call("192.168.5.100", "/24"), "192.168.5.0");
    }

    #[test]
    fn slash8_network() {
        assert_eq!(call("10.55.33.1", "/8"), "10.0.0.0");
    }

    #[test]
    fn invalid_mask_returns_error() {
        let result = call("10.0.0.1", "/33");
        assert!(result.contains("Invalid"));
    }
}
