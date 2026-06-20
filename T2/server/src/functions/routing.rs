use std::net::Ipv4Addr;

use crate::models::route::{Route, RoutingTable};

use super::utils::{dotted_subnet_to_bits, parse_cidr_or_mask_to_bits};
//name: String, network: String, mask: String, priority: u32
pub fn handle_route_add_requests(values: Vec<&[u8]>) -> String {
    let name = match String::from_utf8(values[0].to_vec()) {
        Ok(name) => name,
        Err(_) => return "Invalid route name provided!".to_string(),
    };

    let network = match String::from_utf8(values[1].to_vec()) {
        Ok(network) => network,
        Err(_) => return "Invalid network provided!".to_string(),
    };

    let mask = match String::from_utf8(values[2].to_vec()) {
        Ok(mask) => mask,
        Err(_) => return "Invalid mask provided!".to_string(),
    };

    let priority = match String::from_utf8(values[3].to_vec()) {
        Ok(priority_str) => match priority_str.parse::<u32>() {
            Ok(priority) => priority,
            Err(_) => return "Invalid priority provided!".to_string(),
        },
        Err(_) => return "Invalid priority provided!".to_string(),
    };

    let network_bits = match dotted_subnet_to_bits(&network) {
        Ok(bits) => bits,
        Err(_) => return "Invalid network provided!".to_string(),
    };
    let mask_bits = match parse_cidr_or_mask_to_bits(&mask) {
        Ok(bits) => bits,
        Err(_) => return "Invalid mask provided!".to_string(),
    };

    let route = Route {
        name,
        network: Ipv4Addr::from_bits(network_bits),
        mask: Ipv4Addr::from_bits(mask_bits),
        priority,
    };

    let routing_table = RoutingTable::get_instance();
    routing_table.add(route)
}

pub fn handle_route_del_requests(values: Vec<&[u8]>) -> String {
    let name = match String::from_utf8(values[0].to_vec()) {
        Ok(name) => name,
        Err(_) => return "Invalid route name provided!".to_string(),
    };

    let routing_table = RoutingTable::get_instance();
    if routing_table.delete(&name) {
        "Route deleted successfully!".to_string()
    } else {
        "Route not found!".to_string()
    }
}

pub fn handle_route_get_requests(values: Vec<&[u8]>, debug: bool) -> String {
    let ip = match String::from_utf8(values[0].to_vec()) {
        Ok(ip) => ip,
        Err(_) => return "Invalid destination IP provided!".to_string(),
    };

    let dest_ip_bits = match dotted_subnet_to_bits(ip.trim()) {
        Ok(bits) => bits,
        Err(_) => return "Invalid destination IP provided!".to_string(),
    };

    let routing_table = RoutingTable::get_instance();
    routing_table.route(Ipv4Addr::from_bits(dest_ip_bits), debug)
}

#[cfg(test)]
mod tests {
    use super::{handle_route_add_requests, handle_route_del_requests, handle_route_get_requests};
    use crate::models::route::RoutingTable;
    use std::sync::{LazyLock, Mutex};

    static TEST_LOCK: LazyLock<Mutex<()>> = LazyLock::new(|| Mutex::new(()));

    fn clear_table() {
        RoutingTable::get_instance().clear();
    }

    fn call_add(name: &str, network: &str, mask: &str, priority: &str) -> String {
        let owned: Vec<Vec<u8>> = vec![
            name.as_bytes().to_vec(),
            network.as_bytes().to_vec(),
            mask.as_bytes().to_vec(),
            priority.as_bytes().to_vec(),
        ];
        handle_route_add_requests(owned.iter().map(|v| v.as_slice()).collect())
    }

    fn call_del(name: &str) -> String {
        let owned: Vec<Vec<u8>> = vec![name.as_bytes().to_vec()];
        handle_route_del_requests(owned.iter().map(|v| v.as_slice()).collect())
    }

    fn call_get(ip: &str, debug: bool) -> String {
        let owned: Vec<Vec<u8>> = vec![ip.as_bytes().to_vec()];
        handle_route_get_requests(owned.iter().map(|v| v.as_slice()).collect(), debug)
    }

    #[test]
    fn add_route_success() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let result = call_add("office", "10.10.1.0", "/24", "10");

        assert!(result.contains("office") && result.contains("added successfully"));
        clear_table();
    }

    #[test]
    fn add_route_invalid_network() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let result = call_add("office", "10.10.999.0", "/24", "10");

        assert_eq!(result, "Invalid network provided!");
        clear_table();
    }

    #[test]
    fn add_route_invalid_mask() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let result = call_add("office", "10.10.1.0", "/33", "10");

        assert_eq!(result, "Invalid mask provided!");
        clear_table();
    }

    #[test]
    fn add_route_invalid_priority() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let result = call_add("office", "10.10.1.0", "/24", "high");

        assert_eq!(result, "Invalid priority provided!");
        clear_table();
    }

    #[test]
    fn add_route_invalid_name_utf8() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let name = vec![0xFFu8];
        let network = b"10.10.1.0".to_vec();
        let mask = b"/24".to_vec();
        let priority = b"10".to_vec();
        let values: Vec<&[u8]> = vec![&name, &network, &mask, &priority];
        let result = handle_route_add_requests(values);

        assert_eq!(result, "Invalid route name provided!");
        clear_table();
    }

    #[test]
    fn delete_existing_route() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let add_result = call_add("wan", "172.16.0.0", "/16", "5");
        assert!(add_result.contains("added successfully"));
        let result = call_del("wan");

        assert_eq!(result, "Route deleted successfully!");
        clear_table();
    }

    #[test]
    fn delete_route_not_found() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let result = call_del("missing");

        assert_eq!(result, "Route not found!");
        clear_table();
    }

    #[test]
    fn delete_invalid_name_utf8() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let name = vec![0xFFu8];
        let values: Vec<&[u8]> = vec![&name];
        let result = handle_route_del_requests(values);

        assert_eq!(result, "Invalid route name provided!");
        clear_table();
    }

    #[test]
    fn get_route_selects_added_route() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let add_result = call_add("lan", "192.168.1.0", "/24", "1");
        assert!(add_result.contains("added successfully"));
        let result = call_get("192.168.1.42", false);

        assert!(result.contains("Selected Route: 'lan'"));
        clear_table();
    }

    #[test]
    fn get_route_invalid_ip() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let result = call_get("192.168.999.1", false);

        assert_eq!(result, "Invalid destination IP provided!");
        clear_table();
    }

    #[test]
    fn get_route_debug_output() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let add_result = call_add("dmz", "10.0.5.0", "/24", "20");
        assert!(add_result.contains("added successfully"));
        let result = call_get("10.0.5.9", true);

        assert!(result.contains("[DEBUG] Routing packet destined for"));
        assert!(result.contains("Selected Route: 'dmz'"));
        clear_table();
    }

    #[test]
    fn get_route_no_match() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let add_result = call_add("corp", "10.10.0.0", "/16", "10");
        assert!(add_result.contains("added successfully"));
        let result = call_get("192.168.10.1", false);

        assert!(result.contains("No matching route found"));
        clear_table();
    }

    #[test]
    fn add_route_duplicate_name() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        clear_table();

        let first = call_add("vpn", "10.0.0.0", "/8", "50");
        assert!(first.contains("added successfully"));

        let second = call_add("vpn", "192.168.0.0", "/16", "30");
        assert!(second.contains("already exists"));

        clear_table();
    }
}
