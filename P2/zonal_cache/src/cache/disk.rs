//! Lectura y escritura de entradas del cache en disco.
//!
//! Cada entrada son dos archivos hermanos: `<key>.body` con los bytes y
//! `<key>.meta` con un JSON pequeño (creado cuándo, tamaño, extensión,
//! status del origen, content-type). El meta se lee primero para
//! validar TTL antes de leer el body, que puede ser grande.

use std::io;
use std::path::Path;

use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::cache::keys::entry_path;

/// Metadata sidecar de una entrada del cache. Sirve para decidir
/// frescura (TTL), reconstruir el índice en boot scan, y relayar
/// status + content-type al cliente sin volver a tocar al origen.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct EntryMeta {
    /// URL completa del origen que rellenó esta entrada.
    pub url: String,

    /// Unix timestamp (segundos) cuando se almacenó.
    pub created_at: u64,

    /// Tamaño del body en bytes. Redundante con `body.metadata().len()`
    /// pero evita un syscall al sumar el bucket.
    pub size_bytes: u64,

    /// Extensión del archivo (sin punto, lowercased). Se usa para la
    /// política de eviction "misma extensión primero" si se implementa.
    pub extension: String,

    /// Status code que devolvió el origen en el momento del store. Solo
    /// 2xx se cachea, pero guardamos el numero exacto por trazabilidad.
    pub status: u16,

    /// Content-Type que devolvió el origen, si vino. Se relaya al
    /// cliente en HIT.
    pub content_type: Option<String>,
}

/// Almacena una entrada en disco: crea directorios, escribe body y meta.
/// Si los archivos ya existen, los sobreescribe (refresh tras stale).
pub async fn write(
    root: &Path,
    domain_id: &str,
    key: &str,
    body: &[u8],
    meta: &EntryMeta,
) -> io::Result<()> {
    let body_path = entry_path(root, domain_id, key, "body");
    let meta_path = entry_path(root, domain_id, key, "meta");

    if let Some(parent) = body_path.parent() {
        fs::create_dir_all(parent).await?;
    }

    let meta_json = serde_json::to_vec(meta)
        .map_err(|error| io::Error::new(io::ErrorKind::Other, error.to_string()))?;

    fs::write(&body_path, body).await?;
    fs::write(&meta_path, meta_json).await?;
    Ok(())
}

/// Lee una entrada del disco. Devuelve `Ok(None)` si el meta no existe
/// (no estaba cacheada). Si el meta existe pero el body falta, devuelve
/// error (estado inconsistente).
pub async fn read(
    root: &Path,
    domain_id: &str,
    key: &str,
) -> io::Result<Option<(EntryMeta, Vec<u8>)>> {
    let meta_path = entry_path(root, domain_id, key, "meta");

    let meta_bytes = match fs::read(&meta_path).await {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };

    let meta: EntryMeta = serde_json::from_slice(&meta_bytes)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error.to_string()))?;

    let body_path = entry_path(root, domain_id, key, "body");
    let body = fs::read(&body_path).await?;

    Ok(Some((meta, body)))
}

/// Borra body + meta de una entrada. No falla si ya no estaban (eviction
/// concurrente posible).
pub async fn remove(root: &Path, domain_id: &str, key: &str) -> io::Result<()> {
    let body_path = entry_path(root, domain_id, key, "body");
    let meta_path = entry_path(root, domain_id, key, "meta");

    if let Err(error) = fs::remove_file(&body_path).await {
        if error.kind() != io::ErrorKind::NotFound {
            return Err(error);
        }
    }
    if let Err(error) = fs::remove_file(&meta_path).await {
        if error.kind() != io::ErrorKind::NotFound {
            return Err(error);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn now_secs() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs()
    }

    fn sample_meta() -> EntryMeta {
        EntryMeta {
            url: "http://example.com/".to_string(),
            created_at: now_secs(),
            size_bytes: 11,
            extension: "html".to_string(),
            status: 200,
            content_type: Some("text/html".to_string()),
        }
    }

    #[tokio::test]
    async fn write_then_read_roundtrip() {
        let root = tempfile::tempdir().unwrap();
        let meta = sample_meta();
        let body = b"hello world";
        let key = "deadbeef".to_string();

        write(root.path(), "wikitest", &key, body, &meta).await.unwrap();

        let (read_meta, read_body) = read(root.path(), "wikitest", &key).await.unwrap().unwrap();
        assert_eq!(read_meta.url, meta.url);
        assert_eq!(read_meta.size_bytes, meta.size_bytes);
        assert_eq!(read_body, body);
    }

    #[tokio::test]
    async fn read_missing_returns_none() {
        let root = tempfile::tempdir().unwrap();
        let result = read(root.path(), "wikitest", "nope").await.unwrap();
        assert!(result.is_none());
    }

    #[tokio::test]
    async fn remove_drops_both_files() {
        let root = tempfile::tempdir().unwrap();
        let meta = sample_meta();
        let body = b"x";
        write(root.path(), "wikitest", "k1", body, &meta).await.unwrap();

        remove(root.path(), "wikitest", "k1").await.unwrap();

        let result = read(root.path(), "wikitest", "k1").await.unwrap();
        assert!(result.is_none());
    }

    #[tokio::test]
    async fn remove_is_idempotent() {
        let root = tempfile::tempdir().unwrap();
        // Borrar lo que no existe no debe fallar.
        remove(root.path(), "wikitest", "ghost").await.unwrap();
    }
}
