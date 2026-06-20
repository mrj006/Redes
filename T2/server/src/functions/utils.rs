use std::io::Result;

use crate::errors::generic_error;

pub fn parse_cidr_or_mask_to_bits(mask: &str) -> Result<u32> {
    match mask.starts_with('/') {
        true => cidr_to_mask_bits(mask),
        false => dotted_mask_to_bits(mask),
    }
}

fn cidr_to_mask_bits(cidr: &str) -> Result<u32> {
    let cidr: u8 = cidr[1..].parse()
        .map_err(|_| generic_error("Invalid CIDR notation provided!".to_string()))?;

    if cidr > 32 {
        return Err(generic_error("Invalid CIDR notation provided!".to_string()));
    }

    if cidr == 0 {
        Ok(0)
    } else {
        Ok((!0u32) << (32 - cidr))
    }
}

fn dotted_mask_to_bits(mask: &str) -> Result<u32> {
    match dotted_notation_to_bits(mask) {
        Ok(bits) => {
            let prefix_length = bits.leading_ones();

            let expected_bits = if prefix_length == 0 {
                0
            } else {
                (!0u32) << (32 - prefix_length)
            };

            if bits != expected_bits {
                return Err(generic_error("Invalid dotted-notation mask provided!".to_string()));
            }

            Ok(bits)
        },
        Err(_) => Err(generic_error("Invalid dotted-notation mask provided!".to_string())),
    }
}

pub fn dotted_subnet_to_bits(subnet: &str) -> Result<u32> {
    match dotted_notation_to_bits(subnet) {
        Ok(bits) => Ok(bits),
        Err(_) => Err(generic_error("Invalid dotted-notation subnet provided!".to_string())),
    }
}

fn dotted_notation_to_bits(value: &str) -> Result<u32> {
    let octets: Vec<&str> = value.split('.').collect();
    if octets.len() != 4 {
        return Err(generic_error("Invalid dotted-notation value provided!".to_string()));
    }

    let mut bits = 0u32;
    for octet in octets {
        match octet.parse::<u8>() {
            Ok(num) => bits = (bits << 8) | num as u32,
            Err(_) => return Err(generic_error("Invalid dotted-notation value provided!".to_string())),
        }
    }
    Ok(bits)
}
