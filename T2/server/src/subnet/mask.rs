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

#[cfg(test)]
mod tests {
    use super::handle_mask_request;

    fn call(mask: &str) -> String {
        let owned: Vec<Vec<u8>> = vec![mask.as_bytes().to_vec()];
        handle_mask_request(owned.iter().map(|v| v.as_slice()).collect())
    }

    #[test]
    fn cidr_to_dotted_27() {
        assert_eq!(call("/27"), "255.255.255.224");
    }

    #[test]
    fn cidr_to_dotted_24() {
        assert_eq!(call("/24"), "255.255.255.0");
    }

    #[test]
    fn dotted_to_cidr_24() {
        assert_eq!(call("255.255.255.0"), "/24");
    }

    #[test]
    fn dotted_to_cidr_16() {
        assert_eq!(call("255.255.0.0"), "/16");
    }

    #[test]
    fn cidr_to_dotted_8() {
        assert_eq!(call("/8"), "255.0.0.0");
    }

    #[test]
    fn invalid_cidr_returns_error() {
        let result = call("/33");
        assert!(result.contains("Invalid"));
    }
}
