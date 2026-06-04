//! Derivación de la key del cache de disco y su ruta en el filesystem.
//!
//! Cada entrada del cache se identifica por `sha256(domain_id + url)`
//! representado en hex. La ruta agrega un prefix de 2 chars para
//! evitar millones de archivos en un solo directorio (problema clásico
//! de filesystems ext4/xfs en listings de directorios grandes).

use std::path::PathBuf;

use sha2::{Digest, Sha256};

/// Key estable de una entrada del cache. Se deriva de `domain_id + url`
/// y queda como hex de 64 chars (256 bits de SHA-256). Determinístico:
/// la misma `(domain, url)` siempre da la misma key.
pub fn derive_key(domain_id: &str, url: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(domain_id.as_bytes());
    hasher.update(b"|");
    hasher.update(url.as_bytes());
    let digest = hasher.finalize();
    hex_encode(&digest)
}

/// Convierte un slice de bytes a hex en minúsculas. Hand-rolled para
/// evitar la dep `hex`.
fn hex_encode(bytes: &[u8]) -> String {
    const HEX_DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push(HEX_DIGITS[(byte >> 4) as usize] as char);
        output.push(HEX_DIGITS[(byte & 0x0f) as usize] as char);
    }
    output
}

/// Construye la ruta absoluta a uno de los dos archivos de una entrada
/// del cache (`body` o `meta`). Layout:
/// `<root>/<domain_id>/<prefix>/<key>.<suffix>` donde `prefix` son los
/// primeros 2 chars de la key (sharding para no acumular millones de
/// archivos en un mismo directorio).
pub fn entry_path(root: &std::path::Path, domain_id: &str, key: &str, suffix: &str) -> PathBuf {
    let prefix = &key[..2.min(key.len())];
    root.join(domain_id).join(prefix).join(format!("{}.{}", key, suffix))
}

/// Devuelve la ruta del directorio del bucket de un dominio:
/// `<root>/<domain_id>`. Útil para el boot scan que recorre todas las
/// entradas de un dominio.
pub fn bucket_dir(root: &std::path::Path, domain_id: &str) -> PathBuf {
    root.join(domain_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn key_is_deterministic() {
        let a = derive_key("wikitest", "http://example.com/");
        let b = derive_key("wikitest", "http://example.com/");
        assert_eq!(a, b);
        assert_eq!(a.len(), 64);
    }

    #[test]
    fn different_inputs_produce_different_keys() {
        let a = derive_key("wikitest", "http://example.com/");
        let b = derive_key("wikitest", "http://example.com/foo");
        let c = derive_key("other-domain", "http://example.com/");
        assert_ne!(a, b);
        assert_ne!(a, c);
        assert_ne!(b, c);
    }

    #[test]
    fn entry_path_uses_two_char_prefix() {
        let key = "abcdef0123456789".to_string();
        let path = entry_path(Path::new("/var/cache"), "wikitest", &key, "body");
        assert_eq!(
            path.to_str().unwrap(),
            "/var/cache/wikitest/ab/abcdef0123456789.body"
        );
    }

    #[test]
    fn bucket_dir_strips_extras() {
        let dir = bucket_dir(Path::new("/var/cache"), "wikitest");
        assert_eq!(dir.to_str().unwrap(), "/var/cache/wikitest");
    }

    #[test]
    fn hex_encode_known_value() {
        // sha256 vacío conocido: e3b0c442...
        let mut hasher = Sha256::new();
        hasher.update(b"");
        let out = hex_encode(&hasher.finalize());
        assert_eq!(
            out,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }
}
