use std::collections::HashMap;
use std::net::Ipv4Addr;
use std::sync::{Arc, LazyLock};

use parking_lot::Mutex;

use super::utils::{parse_cidr_or_mask_to_bits, dotted_subnet_to_bits};

#[derive(Debug, Clone)]
pub struct Route {
    pub name: String,
    pub network: u32,
    pub mask: u32,
    pub priority: u32,
}

/// Process-global routing table shared across connections.
static ROUTES: LazyLock<Arc<Mutex<HashMap<String, Route>>>> =
    LazyLock::new(|| Arc::new(Mutex::new(HashMap::new())));

pub fn handle_route_set_request(values: Vec<&[u8]>) -> String {
    let name = match String::from_utf8(values[0].to_vec()) {
        Ok(name) => name,
        Err(_) => return "Invalid route name provided!".to_string(),
    };

    let network_ip = match String::from_utf8(values[1].to_vec()) {
        Ok(network_ip) => network_ip,
        Err(_) => return "Invalid network number provided!".to_string(),
    };

    let mask = match String::from_utf8(values[2].to_vec()) {
        Ok(mask) => mask,
        Err(_) => return "Invalid mask provided!".to_string(),
    };

    let priority = match String::from_utf8(values[3].to_vec()) {
        Ok(priority) => priority,
        Err(_) => return "Invalid priority provided!".to_string(),
    };

    let mask_bits = match parse_cidr_or_mask_to_bits(&mask) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let network_bits = match dotted_subnet_to_bits(&network_ip) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let priority = match priority.parse::<u32>() {
        Ok(priority) => priority,
        Err(_) => return "Invalid priority provided!".to_string(),
    };

    let network = network_bits & mask_bits;

    let route = Route {
        name: name.clone(),
        network,
        mask: mask_bits,
        priority,
    };

    let routes = Arc::clone(&*ROUTES);
    let mut routes = routes.lock();

    if routes.contains_key(&name) {
        return format!("Route name '{}' already exists!", name);
    }

    routes.insert(name.clone(), route);

    format!(
        "Route {} set: {}/{} priority {}",
        name,
        Ipv4Addr::from_bits(network),
        mask_bits.count_ones(),
        priority
    )
}

pub fn handle_route_del_request(values: Vec<&[u8]>) -> String {
    let name = match String::from_utf8(values[0].to_vec()) {
        Ok(name) => name,
        Err(_) => return "Invalid route name provided!".to_string(),
    };

    let routes = Arc::clone(&*ROUTES);
    let mut routes = routes.lock();

    match routes.remove(&name) {
        Some(_) => format!("Route {} deleted", name),
        None => format!("Route name '{}' not found!", name),
    }
}

pub fn handle_route_get_request(values: Vec<&[u8]>) -> String {
    let request = match String::from_utf8(values[0].to_vec()) {
        Ok(request) => request,
        Err(_) => return "Invalid IP address provided!".to_string(),
    };

    let mut tokens = request.split_whitespace();

    let ip = match tokens.next() {
        Some(ip) => ip.to_string(),
        None => return "Invalid IP address provided!".to_string(),
    };

    let debug = parse_debug_flag(tokens);

    let ip_bits = match dotted_subnet_to_bits(&ip) {
        Ok(bits) => bits,
        Err(e) => return e.to_string(),
    };

    let routes = Arc::clone(&*ROUTES);
    let routes = routes.lock();

    let mut matches: Vec<&Route> = routes
        .values()
        .filter(|route| (ip_bits & route.mask) == route.network)
        .collect();

    if matches.is_empty() {
        return "No matching route!".to_string();
    }

    matches.sort_by(|left, right| {
        right.mask.count_ones().cmp(&left.mask.count_ones())
            .then(left.priority.cmp(&right.priority))
    });

    let chosen = matches[0];

    match debug {
        true => format_debug(&ip, &matches, chosen),
        false => chosen.name.clone(),
    }
}

fn parse_debug_flag<'a>(mut tokens: impl Iterator<Item = &'a str>) -> bool {
    match tokens.find(|token| token.eq_ignore_ascii_case("DEBUG")) {
        Some(_) => tokens.next().is_some_and(|value| value.eq_ignore_ascii_case("true")),
        None => false,
    }
}

fn format_debug(ip: &str, candidates: &[&Route], chosen: &Route) -> String {
    let mut lines = vec![format!("Routing {} (debug)", ip), "Candidates:".to_string()];

    for route in candidates {
        lines.push(format!(
            "  {} {}/{} priority {}",
            route.name,
            Ipv4Addr::from_bits(route.network),
            route.mask.count_ones(),
            route.priority
        ));
    }

    lines.push(format!(
        "Selected: {} (prefix /{}, priority {})",
        chosen.name,
        chosen.mask.count_ones(),
        chosen.priority
    ));
    lines.push(chosen.name.clone());

    lines.join("\n")
}
