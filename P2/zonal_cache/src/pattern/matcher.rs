use crate::models::url_config::UrlConfig;

/// Separa un `pattern` (URL completa del origen) en su base
/// (`esquema://host[:puerto]`) y su componente de path con wildcard.
///
/// `"https://en.wikipedia.org/wiki/*"` → `("https://en.wikipedia.org", "/wiki/*")`.
/// Si la URL no trae path, el path es `"/"`. Si no trae esquema, la base
/// queda vacía y todo se trata como path.
pub fn split_origin_and_path(pattern: &str) -> (&str, &str) {
    let after_scheme = match pattern.find("://") {
        Some(index) => index + 3,
        None => return ("", pattern),
    };

    match pattern[after_scheme..].find('/') {
        Some(slash) => {
            let path_start = after_scheme + slash;
            (&pattern[..path_start], &pattern[path_start..])
        }
        None => (pattern, "/"),
    }
}

/// Elige la regla cuyo path matchea el path entrante y tiene el mayor
/// conteo de caracteres literales (el patrón más específico). Empate →
/// la primera del slice.
///
/// El `pattern` de cada regla es la URL completa del origen; para el
/// match solo importa su componente de path, que se compara contra
/// `request_path`. Si ninguna matchea, `None` (el caller decide 404).
pub fn find_best_match<'a>(
    request_path: &str,
    configs: &'a [UrlConfig],
) -> Option<&'a UrlConfig> {
    let mut best: Option<(&UrlConfig, usize)> = None;

    for config in configs {
        let (_, path_pattern) = split_origin_and_path(&config.pattern);
        if let Some(score) = path_score(request_path, path_pattern) {
            match best {
                None => best = Some((config, score)),
                Some((_, current)) if score > current => best = Some((config, score)),
                _ => {}
            }
        }
    }

    best.map(|(config, _)| config)
}

/// Arma la URL del origen: base (`esquema://host`) del `pattern`
/// matcheado + el path entrante tal cual.
///
/// El cache es proxy transparente: pide al origen el MISMO path que pidió
/// el cliente; solo cambia el host público por el host del origen.
/// `("https://en.wikipedia.org/wiki/*", "/wiki/Rust")` →
/// `"https://en.wikipedia.org/wiki/Rust"`.
pub fn build_origin_url(pattern: &str, request_path: &str) -> String {
    let (origin_base, _) = split_origin_and_path(pattern);
    format!("{}{}", origin_base, request_path)
}

/// Calcula el score (conteo de literales) del path-pattern contra el path
/// entrante. `Some(score)` si matchea, `None` si no. El `*` puede ir solo
/// al inicio, solo al final, en ambos extremos, o no estar.
fn path_score(path: &str, path_pattern: &str) -> Option<usize> {
    let starts_wild = path_pattern.starts_with('*');
    let ends_wild = path_pattern.ends_with('*');
    let literal = path_pattern.trim_start_matches('*').trim_end_matches('*');

    let matched = match (starts_wild, ends_wild) {
        (false, false) => path == literal,
        (false, true) => path.starts_with(literal),
        (true, false) => path.ends_with(literal),
        (true, true) => path.contains(literal),
    };

    if matched {
        Some(literal.chars().count())
    } else {
        None
    }
}
