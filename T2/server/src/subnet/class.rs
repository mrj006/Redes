use super::utils::dotted_subnet_to_bits;

pub fn handle_ip_class_request(values: Vec<&[u8]>) -> String {
    let ip = match String::from_utf8(values[0].to_vec()) {
        Ok(ip) => ip,
        Err(_) => return "Invalid IP address provided!".to_string(),
    };

    let ip_bits = match dotted_subnet_to_bits(&ip) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let first_octet = (ip_bits >> 24) as u8;

    let class = match first_octet {
        0..=127 => "A",
        128..=191 => "B",
        192..=223 => "C",
        224..=239 => "D",
        240..=255 => "E",
    };

    format!("Clase {}", class)
}

#[cfg(test)]
mod tests {
    use super::handle_ip_class_request;

    fn call(ip: &str) -> String {
        let owned: Vec<Vec<u8>> = vec![ip.as_bytes().to_vec()];
        handle_ip_class_request(owned.iter().map(|v| v.as_slice()).collect())
    }

    #[test]
    fn class_a_low() {
        assert_eq!(call("0.0.0.1"), "Clase A");
    }

    #[test]
    fn class_a_typical() {
        assert_eq!(call("10.8.2.5"), "Clase A");
    }

    #[test]
    fn class_a_boundary() {
        assert_eq!(call("127.255.255.255"), "Clase A");
    }

    #[test]
    fn class_b() {
        assert_eq!(call("172.16.0.1"), "Clase B");
    }

    #[test]
    fn class_c() {
        assert_eq!(call("192.168.0.1"), "Clase C");
    }

    #[test]
    fn class_d() {
        assert_eq!(call("224.0.0.1"), "Clase D");
    }

    #[test]
    fn class_e() {
        assert_eq!(call("240.0.0.1"), "Clase E");
    }

    #[test]
    fn invalid_ip_returns_error() {
        let result = call("not.valid");
        assert!(result.contains("Invalid"));
    }
}
