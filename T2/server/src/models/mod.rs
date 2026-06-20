pub mod env;
pub mod route;

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Write;
    use std::net::Ipv4Addr;
    use std::sync::{LazyLock, Mutex};

    const ENV_PATH: &str = "./.env";
    static TEST_LOCK: LazyLock<Mutex<()>> = LazyLock::new(|| Mutex::new(()));

    fn rename(from: &str, to: &str) {
        match fs::exists(from) {
            Ok(true) => {
                fs::rename(from, to).unwrap();
            }
            Err(e) => panic!("Unable to check if file '{}' exists!\n{}", from, e),
            _ => {}
        }
    }

    #[test]
    // The new function will panic if it can't load the .env file
    fn env_new() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");

        match fs::exists(ENV_PATH) {
            Ok(false) => {
                fs::File::create(ENV_PATH).unwrap();
            }
            Err(e) => panic!("Unable to check if .env file exists!\n{}", e),
            _ => {}
        }

        env::Env::new();
    }

    #[test]
    fn env_get() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");

        let bak_path = format!("{}.bak", ENV_PATH);
        rename(ENV_PATH, &bak_path);

        let mut file = fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(ENV_PATH)
            .unwrap();

        writeln!(file, "TEST_KEY=TEST_VALUE_FILE").unwrap();

        let env = env::Env::new();
        let value_file = env.get("TEST_KEY");

        unsafe { std::env::set_var("TEST_KEY", "TEST_VALUE_ENV") };
        let value_env = env.get("TEST_KEY");

        assert_eq!(value_file, Some("TEST_VALUE_FILE".to_string()));
        // The environment variable should take precedence over the file value
        assert_eq!(value_env, Some("TEST_VALUE_ENV".to_string()));

        unsafe { std::env::remove_var("TEST_KEY") };

        // Clean up
        fs::remove_file(ENV_PATH).unwrap();
        rename(&bak_path, ENV_PATH);
    }

    #[test]
    fn route_add_and_delete() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        let routing_table = route::RoutingTable::get_instance();
        routing_table.clear();

        let route1 = route::Route {
            name: "route1".to_string(),
            network: Ipv4Addr::new(192, 168, 1, 0),
            mask: Ipv4Addr::new(255, 255, 255, 0),
            priority: 1,
        };
        let route2 = route::Route {
            name: "route2".to_string(),
            network: Ipv4Addr::new(192, 168, 2, 0),
            mask: Ipv4Addr::new(255, 255, 255, 0),
            priority: 2,
        };

        let result1 = routing_table.add(route1);
        assert!(result1.contains("added successfully"));
        let result2 = routing_table.add(route2);
        assert!(result2.contains("added successfully"));

        assert!(routing_table.delete("route1"));
        assert!(routing_table.delete("route2"));
        routing_table.clear();
    }

    #[test]
    fn route_delete_nonexistent() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        let routing_table = route::RoutingTable::get_instance();
        routing_table.clear();
        assert!(!routing_table.delete("nonexistent"));
        routing_table.clear();
    }

    #[test]
    fn route_selection() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        let routing_table = route::RoutingTable::get_instance();
        routing_table.clear();

        let route1 = route::Route {
            name: "route1".to_string(),
            network: Ipv4Addr::new(192, 168, 1, 0),
            mask: Ipv4Addr::new(255, 255, 255, 0),
            priority: 1,
        };

        let result = routing_table.add(route1);
        assert!(result.contains("added successfully"));

        let dest_ip = Ipv4Addr::new(192, 168, 1, 42);
        let selected_route = routing_table.route(dest_ip, false);
        assert!(selected_route.contains("route1"));
        routing_table.clear();
    }

    #[test]
    fn route_selection_no_match() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        let routing_table = route::RoutingTable::get_instance();
        routing_table.clear();
        let dest_ip = Ipv4Addr::new(10, 0, 0, 1);
        let selected_route = routing_table.route(dest_ip, false);
        assert!(selected_route.contains("No matching route found"));
        routing_table.clear();
    }

    #[test]
    fn route_selection_priority_tiebreak() {
        let _guard = TEST_LOCK.lock().expect("Test lock poisoned");
        let routing_table = route::RoutingTable::get_instance();
        routing_table.clear();

        let route_high_priority = route::Route {
            name: "route_high".to_string(),
            network: Ipv4Addr::new(192, 168, 10, 0),
            mask: Ipv4Addr::new(255, 255, 255, 0),
            priority: 1,
        };

        let route_low_priority = route::Route {
            name: "route_low".to_string(),
            network: Ipv4Addr::new(192, 168, 10, 0),
            mask: Ipv4Addr::new(255, 255, 255, 0),
            priority: 50,
        };

        let result1 = routing_table.add(route_low_priority);
        assert!(result1.contains("added successfully"));
        let result2 = routing_table.add(route_high_priority);
        assert!(result2.contains("added successfully"));

        let selected_route = routing_table.route(Ipv4Addr::new(192, 168, 10, 77), false);
        assert!(selected_route.contains("route_high"));
        routing_table.clear();
    }
}
