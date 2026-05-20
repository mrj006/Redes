pub mod matcher;

#[cfg(test)]
mod tests {
    use super::matcher::find_best_match;
    use crate::models::url_config::UrlConfig;

    // Helper para crear UrlConfig de prueba. ttl/policy/extensions no
    // afectan al matcher, solo importa el campo `pattern`.
    fn cfg(id: &str, pattern: &str) -> UrlConfig {
        UrlConfig {
            id: id.into(),
            pattern: pattern.into(),
            ttl_secs: 60,
            policy: "LRU".into(),
            extensions: vec![],
        }
    }

    #[test]
    fn exact_match() {
        let configs = vec![cfg("exact", "apache.local/index.html")];
        let m = find_best_match("apache.local/index.html", &configs).unwrap();
        assert_eq!(m.id, "exact");
    }

    #[test]
    fn prefix_wildcard_matches() {
        let configs = vec![cfg("prefix", "apache.local/*")];
        let m = find_best_match("apache.local/foo", &configs).unwrap();
        assert_eq!(m.id, "prefix");
    }

    #[test]
    fn suffix_wildcard_matches() {
        let configs = vec![cfg("suffix", "*.foo.com")];
        let m = find_best_match("api.foo.com", &configs).unwrap();
        assert_eq!(m.id, "suffix");
    }

    #[test]
    fn contains_wildcard_matches() {
        let configs = vec![cfg("contains", "*api*")];
        let m = find_best_match("x.api.foo.bar", &configs).unwrap();
        assert_eq!(m.id, "contains");
    }

    #[test]
    fn longest_literal_wins() {
        let configs = vec![
            cfg("short", "apache.local/*"),
            cfg("long", "apache.local/api/*"),
        ];
        let m = find_best_match("apache.local/api/x", &configs).unwrap();
        assert_eq!(m.id, "long");
    }

    #[test]
    fn no_match_returns_none() {
        let configs = vec![cfg("apache", "apache.local/*")];
        let m = find_best_match("other.com/x", &configs);
        assert!(m.is_none());
    }

    #[test]
    fn star_alone_matches_anything() {
        let configs = vec![cfg("all", "*")];
        let m = find_best_match("anything", &configs).unwrap();
        assert_eq!(m.id, "all");
    }

    #[test]
    fn multiple_only_one_matches() {
        let configs = vec![
            cfg("a", "a.com/*"),
            cfg("x", "x.com/*"),
            cfg("z", "z.com/*"),
        ];
        let m = find_best_match("x.com/y", &configs).unwrap();
        assert_eq!(m.id, "x");
    }

    #[test]
    fn tie_first_wins() {
        // both patterns score 13 literal chars; first one in the slice wins
        let configs = vec![
            cfg("first", "apache.local/*"),
            cfg("second", "*.local/api"),
        ];
        let m = find_best_match("apache.local/api", &configs).unwrap();
        assert_eq!(m.id, "first");
    }

    #[test]
    fn longer_beats_universal() {
        let configs = vec![
            cfg("all", "*"),
            cfg("specific", "apache.local/api/*"),
        ];
        let m = find_best_match("apache.local/api/x", &configs).unwrap();
        assert_eq!(m.id, "specific");
    }

    #[test]
    fn empty_configs_returns_none() {
        let configs: Vec<UrlConfig> = vec![];
        let m = find_best_match("apache.local/x", &configs);
        assert!(m.is_none());
    }

    #[test]
    fn exact_beats_suffix() {
        let configs = vec![
            cfg("suffix", "*.local/x"),
            cfg("exact", "apache.local/x"),
        ];
        let m = find_best_match("apache.local/x", &configs).unwrap();
        assert_eq!(m.id, "exact");
    }
}
