pub mod env;
pub mod url_config;

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Write;

    const ENV_PATH: &str = "./.env";

    fn rename(from: &str, to: &str) {
        match fs::exists(from) {
            Ok(true) => {
                fs::rename(from, to).unwrap();
            },
            Err(e) => panic!("Unable to check if file '{}' exists!\n{}", from, e),
            _ => {}
        }
    }

    #[test]
    // The new function will panic if it can't load the .env file
    fn env_new() {
        match fs::exists(ENV_PATH) {
            Ok(false) => {
                fs::File::create(ENV_PATH).unwrap();
            },
            Err(e) => panic!("Unable to check if .env file exists!\n{}", e),
            _ => {}
        }

        env::Env::new();
    }

    #[test]
    // We don't use #[should_panic] to confirm panic reason and complete the clean up
    fn env_new_missing() {
        let bak_path = format!("{}.bak", ENV_PATH);
        rename(ENV_PATH, &bak_path);

        let result = std::panic::catch_unwind(|| {
            env::Env::new();
        });

        assert!(result.is_err(), "Expected panic when .env file is missing!");

        // Clean up
        rename(&bak_path, ENV_PATH);
    }

    #[test]
    fn env_get() {
        let bak_path = format!("{}.bak", ENV_PATH);
        rename(ENV_PATH, &bak_path);

        let mut file = fs::OpenOptions::new()
            .write(true)
            .create(true) // Create the file if it doesn't exist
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

        // Clean up
        fs::remove_file(ENV_PATH).unwrap();
        rename(&bak_path, ENV_PATH);
    }

    #[test]
    // Verifies that the full JSON shape from CLAUDE.md deserializes into UrlConfig
    fn url_config_deserializes_full() {
        let json = r#"{
            "id": "apache-root",
            "pattern": "apache.local/*",
            "ttl_secs": 300,
            "policy": "LRU",
            "extensions": ["html", "css", "js"]
        }"#;

        let cfg: url_config::UrlConfig = serde_json::from_str(json).unwrap();

        assert_eq!(cfg.id, "apache-root");
        assert_eq!(cfg.pattern, "apache.local/*");
        assert_eq!(cfg.ttl_secs, 300);
        assert_eq!(cfg.policy, "LRU");
        assert_eq!(cfg.extensions, vec!["html", "css", "js"]);
    }

    #[test]
    // Verifies an empty extensions array maps to Vec::new() and not an error
    fn url_config_deserializes_with_empty_extensions() {
        let json = r#"{
            "id": "catch-all",
            "pattern": "*",
            "ttl_secs": 60,
            "policy": "FIFO",
            "extensions": []
        }"#;

        let cfg: url_config::UrlConfig = serde_json::from_str(json).unwrap();

        assert_eq!(cfg.id, "catch-all");
        assert_eq!(cfg.pattern, "*");
        assert_eq!(cfg.ttl_secs, 60);
        assert_eq!(cfg.policy, "FIFO");
        assert!(cfg.extensions.is_empty());
    }
}
