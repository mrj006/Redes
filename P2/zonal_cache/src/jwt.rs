//! Lectura del claim `exp` de un JWT sin verificar la firma.
//!
//! El middleware usa esto para descartar tokens vencidos sin pegarle al
//! Node API. La verificación criptográfica de la firma sigue siendo
//! responsabilidad del Node API (vía `verify_session`); acá solo
//! decodificamos el payload base64url y leemos el claim.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde_json::Value;

/// Devuelve el claim `exp` del JWT como unix timestamp (segundos), o
/// `None` si el token está mal formado, el payload no es JSON, o no
/// trae `exp`.
pub fn read_expiry(token: &str) -> Option<u64> {
    let payload = token.split('.').nth(1)?;
    let decoded = URL_SAFE_NO_PAD.decode(payload).ok()?;
    let json: Value = serde_json::from_slice(&decoded).ok()?;
    json.get("exp")?.as_u64()
}

/// Devuelve `true` si el JWT ya venció según su claim `exp`. Si el token
/// no trae `exp` legible, devuelve `false` (no podemos afirmar que
/// venció; dejamos que el backend decida).
pub fn is_expired(token: &str, now_secs: u64) -> bool {
    match read_expiry(token) {
        Some(exp) => exp <= now_secs,
        None => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Helper: construye un JWT artesanal `header.payload.signature` donde
    // el payload trae el `exp` indicado. La firma queda fake porque acá
    // no la chequeamos.
    fn make_token_with_exp(exp: u64) -> String {
        let payload_json = format!(r#"{{"exp":{}}}"#, exp);
        let payload_b64 = URL_SAFE_NO_PAD.encode(payload_json.as_bytes());
        format!("aaa.{}.bbb", payload_b64)
    }

    fn make_token_without_exp() -> String {
        let payload_b64 = URL_SAFE_NO_PAD.encode(b"{\"sub\":\"alice\"}");
        format!("aaa.{}.bbb", payload_b64)
    }

    #[test]
    fn read_expiry_returns_claim_value() {
        let token = make_token_with_exp(1_800_000_000);
        assert_eq!(read_expiry(&token), Some(1_800_000_000));
    }

    #[test]
    fn read_expiry_returns_none_for_malformed_token() {
        assert_eq!(read_expiry("not-a-jwt"), None);
        assert_eq!(read_expiry("a.b"), Some(0).filter(|_| false)); // no falla por longitud raw
        assert_eq!(read_expiry("aaa.!!!not-base64!!!.bbb"), None);
    }

    #[test]
    fn read_expiry_returns_none_without_exp_claim() {
        let token = make_token_without_exp();
        assert_eq!(read_expiry(&token), None);
    }

    #[test]
    fn is_expired_true_when_exp_in_past() {
        let token = make_token_with_exp(1_000);
        assert!(is_expired(&token, 2_000));
    }

    #[test]
    fn is_expired_false_when_exp_in_future() {
        let token = make_token_with_exp(2_000);
        assert!(!is_expired(&token, 1_000));
    }

    #[test]
    fn is_expired_true_when_exp_equals_now() {
        // exp == now → token vencido (no aceptamos "exactamente ahora"
        // como válido; el Node API también lo rechazaría en el próximo tick)
        let token = make_token_with_exp(1_500);
        assert!(is_expired(&token, 1_500));
    }

    #[test]
    fn is_expired_false_when_token_has_no_exp() {
        // Token mal formado o sin claim exp → no podemos decidir local;
        // dejamos que el backend lo rechace.
        assert!(!is_expired("garbage", 9_999));
        let token = make_token_without_exp();
        assert!(!is_expired(&token, 9_999));
    }
}
