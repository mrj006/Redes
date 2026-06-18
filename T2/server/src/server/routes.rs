use std::io::Result;

use wildcard::WildcardBuilder;

use crate::errors::{generic_transform_error, generic_error};
use crate::subnet::broadcast::handle_broadcast_request;
use crate::subnet::class::handle_ip_class_request;
use crate::subnet::network::handle_network_request;
use crate::subnet::hosts::{handle_hosts_range_request, handle_hosts_count_request};
use crate::subnet::mask::handle_mask_request;
use crate::subnet::random::handle_random_subnets_request;
use crate::subnet::route::{handle_route_set_request, handle_route_del_request, handle_route_get_request};

pub fn handle_route(message: String) -> Result<String> {
    let broadcast_pattern = "GET BROADCAST IP * MASK *";
    let network_pattern = "GET NETWORK NUMBER IP * MASK *";
    let host_range_pattern = "GET HOSTS RANGE IP * MASK *";
    let mask_pattern = "GET NETMASK MASK *";
    let host_count_pattern = "GET HOSTS COUNT MASK *";
    let class_pattern = "GET IP CLASS *";
    let subnet_pattern = "GET RANDOM SUBNETS NETWORK NUMBER * MASK * NUMBER * SIZE *";
    let route_set_pattern = "SET ROUTE * NETWORK NUMBER * MASK * PRIORITY *";
    let route_del_pattern = "DEL ROUTE *";
    let route_get_pattern = "ROUTE IP *";

    let broadcast_wildcard = WildcardBuilder::new(broadcast_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let network_wildcard = WildcardBuilder::new(network_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let host_range_wildcard = WildcardBuilder::new(host_range_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let mask_wildcard = WildcardBuilder::new(mask_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let host_count_wildcard = WildcardBuilder::new(host_count_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let class_wildcard = WildcardBuilder::new(class_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let subnet_wildcard = WildcardBuilder::new(subnet_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let route_set_wildcard = WildcardBuilder::new(route_set_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let route_del_wildcard = WildcardBuilder::new(route_del_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    let route_get_wildcard = WildcardBuilder::new(route_get_pattern.as_bytes())
        .case_insensitive(true)
        .build().map_err(|e| generic_transform_error(e))?;

    match message.as_str() {
        _ if broadcast_wildcard.is_match(message.as_bytes()) => {
            let captures = broadcast_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture broadcast command parameters".to_string()))?;

            Ok(handle_broadcast_request(captures))
        },
        _ if network_wildcard.is_match(message.as_bytes()) => {
            let captures = network_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture network command parameters".to_string()))?;

            Ok(handle_network_request(captures))
        },
        _ if host_range_wildcard.is_match(message.as_bytes()) => {
            let captures = host_range_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture host range command parameters".to_string()))?;

            Ok(handle_hosts_range_request(captures))
        },
        _ if mask_wildcard.is_match(message.as_bytes()) => {
            let captures = mask_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture mask command parameters".to_string()))?;

            Ok(handle_mask_request(captures))
        },
        _ if host_count_wildcard.is_match(message.as_bytes()) => {
                let captures = host_count_wildcard.captures(message.as_bytes())
                    .ok_or_else(|| generic_error("Failed to capture host count command parameters".to_string()))?;
    
                Ok(handle_hosts_count_request(captures))
        },
        _ if class_wildcard.is_match(message.as_bytes()) => {
            let captures = class_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture class command parameters".to_string()))?;

            Ok(handle_ip_class_request(captures))
        },
        _ if subnet_wildcard.is_match(message.as_bytes()) => {
            let captures = subnet_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture subnet command parameters".to_string()))?;

            Ok(handle_random_subnets_request(captures))
        },
        _ if route_set_wildcard.is_match(message.as_bytes()) => {
            let captures = route_set_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture route set command parameters".to_string()))?;

            Ok(handle_route_set_request(captures))
        },
        _ if route_del_wildcard.is_match(message.as_bytes()) => {
            let captures = route_del_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture route del command parameters".to_string()))?;

            Ok(handle_route_del_request(captures))
        },
        _ if route_get_wildcard.is_match(message.as_bytes()) => {
            let captures = route_get_wildcard.captures(message.as_bytes())
                .ok_or_else(|| generic_error("Failed to capture route get command parameters".to_string()))?;

            Ok(handle_route_get_request(captures))
        },
        _ => Ok("Invalid command".to_string()), //TODO: help print with valid commands
    }
}
