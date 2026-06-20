use std::net::Ipv4Addr;
use std::sync::{Arc, LazyLock};

use parking_lot::Mutex;

/// Singleton with `RoutingTable` object that manages the routing table.
static ROUTING_TABLE: LazyLock<Arc<RoutingTable>> = LazyLock::new(build);

fn build() -> Arc<RoutingTable> {
    Arc::new(RoutingTable::build())
}

#[derive(Debug, Clone)]
pub struct Route {
    pub name: String,
    pub network: Ipv4Addr,
    pub mask: Ipv4Addr,
    pub priority: u32,
}

#[derive(Default)]
pub struct RoutingTable {
    routes: Mutex<Vec<Route>>,
}

impl RoutingTable {
    fn build() -> Self {
        Self { routes: Mutex::new(Vec::new()) }
    }

    pub fn get_instance() -> Arc<RoutingTable> {
        Arc::clone(&*ROUTING_TABLE)
    }

    pub fn add(&self, route: Route) -> String {
        // Sanitize the network address to ensure it represents the correct network prefix
        let sanitized_network = Ipv4Addr::from_bits(route.network.to_bits() & route.mask.to_bits());

        let mut clean_route = route;
        clean_route.network = sanitized_network;

        let mut routes = self.routes.lock();

        if routes.iter().any(|r| r.name == clean_route.name) {
            return format!("Route with name '{}' already exists!", clean_route.name);
        }

        let route_name = clean_route.name.clone();

        routes.push(clean_route);
        format!("Route '{}' added successfully.", route_name)
    }

    pub fn delete(&self, name: &str) -> bool {
        let mut routes = self.routes.lock();
        let initial_len = routes.len();
        routes.retain(|r| r.name != name);
        routes.len() < initial_len
    }

    #[cfg(test)]
    pub fn clear(&self) {
        self.routes.lock().clear();
    }

    /// Receives a destination IP and returns the matching route name.
    /// Optional debug parameter outputs detailed selection logic.
    pub fn route(&self, dest_ip: Ipv4Addr, debug: bool) -> String {
        let dest_bits = dest_ip.to_bits();
        let mut matching_routes: Vec<&Route> = Vec::new();
        let mut message = String::new();

        if debug {
            message.push_str(&format!("\n[DEBUG] Routing packet destined for: {}\n", dest_ip));
            message.push_str("[DEBUG] Checking matching rules against available routes:\n");
        }

        // Filter matching routes
        let routes = self.routes.lock();
        for route in &*routes {
            let mask_bits = route.mask.to_bits();
            let network_bits = route.network.to_bits();

            // Check if (Destination IP AND Mask) equals the Network Address
            let is_match = (dest_bits & mask_bits) == network_bits;

            if debug {
                message.push_str(&format!(
                    "[DEBUG] - Route '{}' ({}/{}): {}\n",
                    route.name,
                    route.network,
                    route.mask,
                    if is_match { "MATCH" } else { "MISMATCH" }
                ));
            }

            if is_match {
                matching_routes.push(route);
            }
        }

        if matching_routes.is_empty() {
            message.push_str("\nNo matching route found. Packet dropped.\n");
            return message;
        }

        // Filter on routing rules (Longest Prefix Match, then Priority)
        matching_routes.sort_by(|a, b| {
            let mask_a = a.mask.to_bits();
            let mask_b = b.mask.to_bits();

            // Longest Prefix Match
            match mask_a.cmp(&mask_b).reverse() {
                std::cmp::Ordering::Equal => {
                    // Priority (lower value -> higher priority)
                    a.priority
                        .cmp(&b.priority)
                        .then_with(|| a.name.cmp(&b.name))
                }
                other => other,
            }
        });

        if debug {
            message.push_str("[DEBUG] Evaluation Order (Best to Worst Match):\n");
            for (idx, r) in matching_routes.iter().enumerate() {
                message.push_str(&format!(
                    "[DEBUG] {}. Name: '{}' [Mask Bits Count: {}, Priority: {}]\n",
                    idx + 1,
                    r.name,
                    r.mask.to_bits().count_ones(),
                    r.priority
                ));
            }
        }

        message.push_str(&format!("\nSelected Route: '{}'\n", matching_routes[0].name));
        message
    }
}
