use crate::models::url_config::UrlConfig;

/// Devuelve el `UrlConfig` cuyo patrón hace match con la URL y tiene
/// el mayor conteo de caracteres literales (Decisión C del `CLAUDE.md`).
///
/// Recorre el slice `configs` una sola vez, evalúa cada patrón con
/// `pattern_score`, y conserva el de mayor score. En caso de empate, gana
/// el primero encontrado (tie-break: first-wins, decisión del usuario
/// 2026-05-19).
///
/// Si ningún patrón matchea, devuelve `None`. El caller (Layer 5) decide
/// qué hacer en ese caso (típicamente 404 o pass-through).
pub fn find_best_match<'a>(
    url: &str,
    configs: &'a [UrlConfig],
) -> Option<&'a UrlConfig> {
    let mut best: Option<(&UrlConfig, usize)> = None;

    for cfg in configs {
        if let Some(score) = pattern_score(url, &cfg.pattern) {
            match best {
                None => best = Some((cfg, score)),
                Some((_, current)) if score > current => best = Some((cfg, score)),
                _ => {}
            }
        }
    }

    best.map(|(cfg, _)| cfg)
}

/// Calcula el "score" (conteo de caracteres literales) de un patrón
/// contra una URL. Devuelve `Some(score)` si hay match, `None` si no.
///
/// El patrón puede tener `*` solo al inicio, solo al final, en ambos
/// extremos, o no tenerlo:
/// - sin `*`: match exacto (`url == literal`)
/// - `foo*`: prefijo (`url.starts_with(literal)`)
/// - `*foo`: sufijo (`url.ends_with(literal)`)
/// - `*foo*`: substring (`url.contains(literal)`)
///
/// El score usa `.chars().count()` (conteo de caracteres Unicode) en vez
/// de `.len()` (bytes) por si alguna URL tiene multibyte.
fn pattern_score(url: &str, pattern: &str) -> Option<usize> {
    let starts_wild = pattern.starts_with('*');
    let ends_wild = pattern.ends_with('*');
    let literal = pattern.trim_start_matches('*').trim_end_matches('*');

    let matched = match (starts_wild, ends_wild) {
        (false, false) => url == literal,
        (false, true) => url.starts_with(literal),
        (true, false) => url.ends_with(literal),
        (true, true) => url.contains(literal),
    };

    if matched {
        Some(literal.chars().count())
    } else {
        None
    }
}
