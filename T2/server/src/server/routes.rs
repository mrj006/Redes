use std::io::Result;
use std::sync::LazyLock;

use wildcard::{Wildcard, WildcardBuilder};

use crate::errors::{generic_error, generic_transform_error};
use crate::functions::broadcast::handle_broadcast_request;
use crate::functions::class::handle_ip_class_request;
use crate::functions::hosts::{handle_hosts_count_request, handle_hosts_range_request};
use crate::functions::mask::handle_mask_request;
use crate::functions::network::handle_network_request;
use crate::functions::random::handle_random_subnets_request;
use crate::functions::routing::{handle_route_add_requests, handle_route_del_requests, handle_route_get_requests};

fn build_wildcard(pattern: &'static str) -> Wildcard<'static, u8> {
    WildcardBuilder::new(pattern.as_bytes())
        .case_insensitive(true)
        .build()
        .expect("Wildcard pattern must be valid")
}

static BROADCAST_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("GET BROADCAST IP * MASK *"));
static NETWORK_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("GET NETWORK NUMBER IP * MASK *"));
static HOST_RANGE_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("GET HOSTS RANGE IP * MASK *"));
static MASK_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("GET NETMASK MASK *"));
static HOST_COUNT_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("GET HOSTS COUNT MASK *"));
static CLASS_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("GET IP CLASS *"));
static SUBNET_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("GET RANDOM SUBNETS NETWORK NUMBER * MASK * NUMBER * SIZE *"));
static ROUTE_SET_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("SET ROUTE * NETWORK NUMBER * MASK * PRIORITY *"));
static ROUTE_DEL_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("DEL ROUTE *"));
static ROUTE_GET_DEBUG_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("ROUTE IP * DEBUG *"));
static ROUTE_GET_WILDCARD: LazyLock<Wildcard<'static, u8>> = LazyLock::new(|| build_wildcard("ROUTE IP *"));

pub fn handle_route(message: String) -> Result<String> {
    match message.as_str() {
        _ if BROADCAST_WILDCARD.is_match(message.as_bytes()) => {
            let captures = BROADCAST_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                    generic_error("Failed to capture broadcast command parameters".to_string())
                })?;

            Ok(handle_broadcast_request(captures))
        }
        _ if NETWORK_WILDCARD.is_match(message.as_bytes()) => {
            let captures = NETWORK_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                    generic_error("Failed to capture network command parameters".to_string())
                })?;

            Ok(handle_network_request(captures))
        }
        _ if HOST_RANGE_WILDCARD.is_match(message.as_bytes()) => {
            let captures = HOST_RANGE_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                generic_error("Failed to capture host range command parameters".to_string())
            })?;

            Ok(handle_hosts_range_request(captures))
        }
        _ if MASK_WILDCARD.is_match(message.as_bytes()) => {
            let captures = MASK_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                generic_error("Failed to capture mask command parameters".to_string())
            })?;

            Ok(handle_mask_request(captures))
        }
        _ if HOST_COUNT_WILDCARD.is_match(message.as_bytes()) => {
            let captures = HOST_COUNT_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                generic_error("Failed to capture host count command parameters".to_string())
            })?;

            Ok(handle_hosts_count_request(captures))
        }
        _ if CLASS_WILDCARD.is_match(message.as_bytes()) => {
            let captures = CLASS_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                generic_error("Failed to capture class command parameters".to_string())
            })?;

            Ok(handle_ip_class_request(captures))
        }
        _ if SUBNET_WILDCARD.is_match(message.as_bytes()) => {
            let captures = SUBNET_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                generic_error("Failed to capture subnet command parameters".to_string())
            })?;

            Ok(handle_random_subnets_request(captures))
        }
        _ if ROUTE_SET_WILDCARD.is_match(message.as_bytes()) => {
            let captures = ROUTE_SET_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                generic_error("Failed to capture route set command parameters".to_string())
            })?;

            Ok(handle_route_add_requests(captures))
        }
        _ if ROUTE_DEL_WILDCARD.is_match(message.as_bytes()) => {
            let captures = ROUTE_DEL_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                generic_error("Failed to capture route delete command parameters".to_string())
            })?;

            Ok(handle_route_del_requests(captures))
        }
        _ if ROUTE_GET_DEBUG_WILDCARD.is_match(message.as_bytes()) => {
            let captures = ROUTE_GET_DEBUG_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                    generic_error("Failed to capture route get command parameters".to_string())
                })?;

            let debug_raw =
                String::from_utf8(captures[1].to_vec()).map_err(generic_transform_error)?;

            let debug = match debug_raw.trim().to_ascii_lowercase().as_str() {
                "true" => true,
                "false" => false,
                _ => return Ok("Invalid debug flag provided! Use true or false.".to_string()),
            };

            Ok(handle_route_get_requests(vec![captures[0]], debug))
        }
        _ if ROUTE_GET_WILDCARD.is_match(message.as_bytes()) => {
            let captures = ROUTE_GET_WILDCARD.captures(message.as_bytes()).ok_or_else(|| {
                    generic_error("Failed to capture route get command parameters".to_string())
                })?;

            Ok(handle_route_get_requests(captures, false))
        }
        _ => Ok("Invalid command".to_string()), //TODO: help print with valid commands
    }
}
