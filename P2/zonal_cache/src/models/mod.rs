pub mod domain_config;
pub mod env;
pub mod session_token;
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
    // Cuando `.env` no existe, `Env::new` cae en un mapa vacio en vez de
    // hacer panic, asi el proceso puede seguir leyendo solo desde
    // `std::env::var`. Este test verifica ese fallback gracioso.
    fn env_new_without_env_file_falls_back_to_empty() {
        let bak_path = format!("{}.bak", ENV_PATH);
        rename(ENV_PATH, &bak_path);

        let env_instance = env::Env::new();
        assert_eq!(env_instance.get("ANY_RANDOM_KEY"), None);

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
    // Verifies that the full JSON shape deserializes into UrlConfig
    fn url_config_deserializes_full() {
        let json = r#"{
            "url_id": "apache-root",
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
            "url_id": "catch-all",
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

    #[test]
    // Verifies the full DomainConfig JSON shape from the Node API spec
    fn domain_config_deserializes_full() {
        let json = r#"{
            "domain_id": "apache-local",
            "name": "apache.local",
            "max_size_mb": 30,
            "urls": [
                {
                    "url_id": "apache-root",
                    "pattern": "apache.local/*",
                    "ttl_secs": 300,
                    "policy": "LRU",
                    "extensions": ["html", "css", "js"]
                }
            ]
        }"#;

        let config: domain_config::DomainConfig = serde_json::from_str(json).unwrap();

        assert_eq!(config.domain_id, "apache-local");
        assert_eq!(config.name, "apache.local");
        assert_eq!(config.max_size_mb, 30);
        assert_eq!(config.urls.len(), 1);
        assert_eq!(config.urls[0].id, "apache-root");
        assert_eq!(config.urls[0].pattern, "apache.local/*");
    }

    #[test]
    // Verifies DomainConfig with zero urls deserializes cleanly
    fn domain_config_deserializes_with_empty_urls() {
        let json = r#"{
            "domain_id": "empty-domain",
            "name": "empty.local",
            "max_size_mb": 10,
            "urls": []
        }"#;

        let config: domain_config::DomainConfig = serde_json::from_str(json).unwrap();
        assert!(config.urls.is_empty());
    }

    #[test]
    // Verifies SessionToken deserializes from the Node API login response shape
    fn session_token_deserializes() {
        let json = r#"{
            "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.signature",
            "expires_at": "2026-05-23T12:00:00Z"
        }"#;

        let token: session_token::SessionToken = serde_json::from_str(json).unwrap();
        assert_eq!(token.token, "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.signature");
        assert_eq!(token.expires_at, "2026-05-23T12:00:00Z");
    }

    #[test]
    // Verifies the manual Debug impl redacts the token field
    fn session_token_debug_redacts_token() {
        let token = session_token::SessionToken {
            token: "super-secret-jwt-payload".to_string(),
            expires_at: "2026-05-23T12:00:00Z".to_string(),
        };

        let debug_output = format!("{:?}", token);
        assert!(
            !debug_output.contains("super-secret-jwt-payload"),
            "Debug output must not contain the raw token value: {}",
            debug_output
        );
        assert!(
            debug_output.contains("***"),
            "Debug output must redact the token to ***: {}",
            debug_output
        );
        // expires_at is not sensitive; should still be visible
        assert!(debug_output.contains("2026-05-23T12:00:00Z"));
    }
}
