pub mod matcher;

#[cfg(test)]
mod tests {
    use super::matcher::{build_origin_url, find_best_match, split_origin_and_path};
    use crate::models::url_config::UrlConfig;

    // El matcher solo mira `pattern` (URL completa del origen).
    fn make_config(id: &str, pattern: &str) -> UrlConfig {
        UrlConfig {
            id: id.into(),
            pattern: pattern.into(),
            ttl_secs: 60,
            policy: "LRU".into(),
            extensions: vec![],
            max_size_mb: 10,
            auth: vec!["apikey".to_string(), "user-pass".to_string()],
        }
    }

    #[test]
    fn splits_scheme_host_from_path() {
        assert_eq!(
            split_origin_and_path("https://en.wikipedia.org/wiki/*"),
            ("https://en.wikipedia.org", "/wiki/*")
        );
    }

    #[test]
    fn splits_host_with_port() {
        assert_eq!(
            split_origin_and_path("http://java-api.svc:8080/api/*"),
            ("http://java-api.svc:8080", "/api/*")
        );
    }

    #[test]
    fn split_without_path_yields_root() {
        assert_eq!(
            split_origin_and_path("http://apache-svc"),
            ("http://apache-svc", "/")
        );
    }

    #[test]
    fn match_exact_path() {
        let configs = vec![make_config("exact", "http://apache-svc/index.html")];
        let matched = find_best_match("/index.html", &configs).unwrap();
        assert_eq!(matched.id, "exact");
    }

    #[test]
    fn match_prefix_wildcard() {
        let configs = vec![make_config("root", "http://apache-svc/*")];
        let matched = find_best_match("/anything/here", &configs).unwrap();
        assert_eq!(matched.id, "root");
    }

    #[test]
    fn longest_literal_path_wins() {
        let configs = vec![
            make_config("root", "http://apache-svc/*"),
            make_config("api", "http://apache-svc/api/*"),
        ];
        let matched = find_best_match("/api/items", &configs).unwrap();
        assert_eq!(matched.id, "api");
    }

    #[test]
    fn distinct_path_prefixes_pick_correctly() {
        let configs = vec![
            make_config("articles", "https://en.wikipedia.org/wiki/*"),
            make_config("assets", "https://en.wikipedia.org/static/*"),
        ];
        assert_eq!(
            find_best_match("/wiki/Rust", &configs).unwrap().id,
            "articles"
        );
        assert_eq!(
            find_best_match("/static/main.css", &configs).unwrap().id,
            "assets"
        );
    }

    #[test]
    fn no_match_returns_none() {
        let configs = vec![make_config("api", "http://svc/api/*")];
        assert!(find_best_match("/other", &configs).is_none());
    }

    #[test]
    fn empty_configs_returns_none() {
        let configs: Vec<UrlConfig> = vec![];
        assert!(find_best_match("/x", &configs).is_none());
    }

    #[test]
    fn tie_first_wins() {
        let configs = vec![
            make_config("first", "http://a-svc/api"),
            make_config("second", "http://b-svc/api"),
        ];
        let matched = find_best_match("/api", &configs).unwrap();
        assert_eq!(matched.id, "first");
    }

    #[test]
    fn specific_beats_root_wildcard() {
        let configs = vec![
            make_config("root", "http://svc/*"),
            make_config("api", "http://svc/api/*"),
        ];
        let matched = find_best_match("/api/x", &configs).unwrap();
        assert_eq!(matched.id, "api");
    }

    #[test]
    fn origin_url_keeps_incoming_path() {
        assert_eq!(
            build_origin_url("https://en.wikipedia.org/wiki/*", "/wiki/Rust"),
            "https://en.wikipedia.org/wiki/Rust"
        );
    }

    #[test]
    fn origin_url_root_path() {
        assert_eq!(
            build_origin_url("http://apache-svc/*", "/"),
            "http://apache-svc/"
        );
    }

    #[test]
    fn origin_url_with_port() {
        assert_eq!(
            build_origin_url("http://java-api.svc:8080/api/*", "/api/items"),
            "http://java-api.svc:8080/api/items"
        );
    }
}
