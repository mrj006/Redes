pub mod matcher;

#[cfg(test)]
mod tests {
    use super::matcher::find_best_match;
    use crate::models::url_config::UrlConfig;

    // Helper para crear UrlConfig de prueba. ttl/policy/extensions no
    // afectan al matcher, solo importa el campo `pattern`.
    fn make_config(id: &str, pattern: &str) -> UrlConfig {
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
        let configs = vec![make_config("exact", "apache.local/index.html")];
        let matched = find_best_match("apache.local/index.html", &configs).unwrap();
        assert_eq!(matched.id, "exact");
    }

    #[test]
    fn prefix_wildcard_matches() {
        let configs = vec![make_config("prefix", "apache.local/*")];
        let matched = find_best_match("apache.local/foo", &configs).unwrap();
        assert_eq!(matched.id, "prefix");
    }

    #[test]
    fn suffix_wildcard_matches() {
        let configs = vec![make_config("suffix", "*.foo.com")];
        let matched = find_best_match("api.foo.com", &configs).unwrap();
        assert_eq!(matched.id, "suffix");
    }

    #[test]
    fn contains_wildcard_matches() {
        let configs = vec![make_config("contains", "*api*")];
        let matched = find_best_match("x.api.foo.bar", &configs).unwrap();
        assert_eq!(matched.id, "contains");
    }

    #[test]
    fn longest_literal_wins() {
        let configs = vec![
            make_config("short", "apache.local/*"),
            make_config("long", "apache.local/api/*"),
        ];
        let matched = find_best_match("apache.local/api/x", &configs).unwrap();
        assert_eq!(matched.id, "long");
    }

    #[test]
    fn no_match_returns_none() {
        let configs = vec![make_config("apache", "apache.local/*")];
        let matched = find_best_match("other.com/x", &configs);
        assert!(matched.is_none());
    }

    #[test]
    fn star_alone_matches_anything() {
        let configs = vec![make_config("all", "*")];
        let matched = find_best_match("anything", &configs).unwrap();
        assert_eq!(matched.id, "all");
    }

    #[test]
    fn multiple_only_one_matches() {
        let configs = vec![
            make_config("a", "a.com/*"),
            make_config("x", "x.com/*"),
            make_config("z", "z.com/*"),
        ];
        let matched = find_best_match("x.com/y", &configs).unwrap();
        assert_eq!(matched.id, "x");
    }

    #[test]
    fn tie_first_wins() {
        // both patterns score 13 literal chars; first one in the slice wins
        let configs = vec![
            make_config("first", "apache.local/*"),
            make_config("second", "*.local/api"),
        ];
        let matched = find_best_match("apache.local/api", &configs).unwrap();
        assert_eq!(matched.id, "first");
    }

    #[test]
    fn longer_beats_universal() {
        let configs = vec![
            make_config("all", "*"),
            make_config("specific", "apache.local/api/*"),
        ];
        let matched = find_best_match("apache.local/api/x", &configs).unwrap();
        assert_eq!(matched.id, "specific");
    }

    #[test]
    fn empty_configs_returns_none() {
        let configs: Vec<UrlConfig> = vec![];
        let matched = find_best_match("apache.local/x", &configs);
        assert!(matched.is_none());
    }

    #[test]
    fn exact_beats_suffix() {
        let configs = vec![
            make_config("suffix", "*.local/x"),
            make_config("exact", "apache.local/x"),
        ];
        let matched = find_best_match("apache.local/x", &configs).unwrap();
        assert_eq!(matched.id, "exact");
    }
}
