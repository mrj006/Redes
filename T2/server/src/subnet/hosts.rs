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

    let net = Ipv4Addr::from_bits(network_bits).octets();
    let first_oct = first_host.octets()[3];
    let last_oct  = last_host.octets()[3];
    format!("{}.{}.{}.{{{}-{}}}", net[0], net[1], net[2], first_oct, last_oct)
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

#[cfg(test)]
mod tests {
    use super::{handle_hosts_range_request, handle_hosts_count_request};

    fn call_range(ip: &str, mask: &str) -> String {
        let owned: Vec<Vec<u8>> = vec![ip.as_bytes().to_vec(), mask.as_bytes().to_vec()];
        handle_hosts_range_request(owned.iter().map(|v| v.as_slice()).collect())
    }

    fn call_count(mask: &str) -> String {
        let owned: Vec<Vec<u8>> = vec![mask.as_bytes().to_vec()];
        handle_hosts_count_request(owned.iter().map(|v| v.as_slice()).collect())
    }

    #[test]
    fn range_cidr() {
        assert_eq!(call_range("10.8.2.5", "/29"), "10.8.2.{1-6}");
    }

    #[test]
    fn range_dotted_mask() {
        assert_eq!(call_range("172.16.0.56", "255.255.255.128"), "172.16.0.{1-126}");
    }

    #[test]
    fn range_slash31_no_hosts() {
        assert_eq!(call_range("10.0.0.0", "/31"), "No usable hosts in this subnet!");
    }

    #[test]
    fn range_slash32_returns_ip() {
        assert_eq!(call_range("192.168.1.5", "/32"), "192.168.1.5");
    }

    #[test]
    fn count_cidr() {
        assert_eq!(call_count("/29"), "6");
    }

    #[test]
    fn count_dotted() {
        assert_eq!(call_count("255.255.255.128"), "126");
    }

    #[test]
    fn count_slash32() {
        assert_eq!(call_count("/32"), "1");
    }

    #[test]
    fn count_slash31_no_hosts() {
        assert_eq!(call_count("/31"), "No usable hosts in this subnet!");
    }

    #[test]
    fn count_slash24() {
        assert_eq!(call_count("/24"), "254");
    }
}

