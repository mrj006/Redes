use axum::http::HeaderMap;

/// Extrae el valor de una cookie específica del header `Cookie` del
/// request. El header tiene formato `name1=value1; name2=value2; ...`
/// (RFC 6265). Si el header falta, no es UTF-8 válido, o no contiene
/// la cookie buscada, devuelve `None`.
///
/// Usado por el middleware de auth para sacar el JWT de sesión que el
/// browser envía como cookie tras login.
pub fn extract_cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    let raw = headers.get("cookie").and_then(|value| value.to_str().ok())?;
    parse_cookie_header_value(raw, name)
}

/// Parsea el valor crudo del header `Cookie` y devuelve el valor de la
/// cookie con el nombre dado. Función pura, testeable sin construir
/// `HeaderMap`.
///
/// Tolerante: ignora pares malformados, hace trim de espacios alrededor
/// del `=`, y soporta múltiples pares separados por `;`.
pub fn parse_cookie_header_value(raw: &str, name: &str) -> Option<String> {
    for entry in raw.split(';') {
        let entry = entry.trim();
        if entry.is_empty() {
            continue;
        }
        if let Some((cookie_name, cookie_value)) = entry.split_once('=') {
            if cookie_name.trim() == name {
                return Some(cookie_value.trim().to_string());
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_single_cookie() {
        let value = parse_cookie_header_value("zonal_session=abc123", "zonal_session");
        assert_eq!(value, Some("abc123".to_string()));
    }

    #[test]
    fn parses_target_cookie_from_multiple() {
        let raw = "first=1; zonal_session=abc123; last=foo";
        assert_eq!(
            parse_cookie_header_value(raw, "zonal_session"),
            Some("abc123".to_string())
        );
        assert_eq!(parse_cookie_header_value(raw, "first"), Some("1".to_string()));
        assert_eq!(
            parse_cookie_header_value(raw, "last"),
            Some("foo".to_string())
        );
    }

    #[test]
    fn returns_none_when_cookie_missing() {
        let raw = "other=value; another=value2";
        assert_eq!(parse_cookie_header_value(raw, "zonal_session"), None);
    }

    #[test]
    fn returns_none_for_empty_header() {
        assert_eq!(parse_cookie_header_value("", "zonal_session"), None);
    }

    #[test]
    fn tolerates_malformed_entries() {
        let raw = "broken; ok=yes; =novalue; another=";
        assert_eq!(parse_cookie_header_value(raw, "ok"), Some("yes".to_string()));
        // empty value still parses
        assert_eq!(
            parse_cookie_header_value(raw, "another"),
            Some("".to_string())
        );
    }

    #[test]
    fn trims_whitespace_around_name() {
        let raw = "  zonal_session  =  abc123  ; other=1";
        assert_eq!(
            parse_cookie_header_value(raw, "zonal_session"),
            Some("abc123".to_string())
        );
    }

    #[test]
    fn extract_cookie_from_headers() {
        let mut headers = HeaderMap::new();
        headers.insert("cookie", "zonal_session=abc123".parse().unwrap());
        assert_eq!(
            extract_cookie(&headers, "zonal_session"),
            Some("abc123".to_string())
        );
    }

    #[test]
    fn extract_cookie_returns_none_when_header_missing() {
        let headers = HeaderMap::new();
        assert_eq!(extract_cookie(&headers, "zonal_session"), None);
    }

}
