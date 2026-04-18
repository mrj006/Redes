# DNS API — Resumen de arquitectura

## Rol en el sistema

El DNS API es el intermediario entre el DNS Interceptor (C++) y el mundo exterior. Hace dos cosas:
- Consultar Firebase para saber si un dominio tiene registro propio
- Reenviar paquetes DNS binarios a 8.8.8.8 cuando no hay registro local

El Interceptor no habla directamente con Firebase ni con 8.8.8.8 — todo pasa por aquí.

---

## Estructura de archivos

```
dns-api/
├── main.go               — arranca el servidor, registra rutas
├── udp/
│   └── forwarder.go      — cliente UDP hacia 8.8.8.8
├── firebase/
│   └── client.go         — lectura de Firestore via REST
├── handlers/
│   ├── exists.go         — GET /api/exists
│   └── dns_resolver.go   — POST /api/dns_resolver
└── tests/
    ├── forwarder_test.go
    ├── firebase_client_test.go
    ├── exists_test.go
    └── dns_resolver_test.go
```

---

## Parte por parte

### `main.go` — punto de entrada

Lee configuración de variables de entorno (ningún valor quemado en código):
- `FIREBASE_PROJECT_ID` — obligatorio, muere si no está
- `FIREBASE_API_KEY` — obligatorio, muere si no está
- `UPSTREAM_DNS` — default 8.8.8.8
- `PORT` — default 8080

Registra tres rutas y arranca Gin. Gin maneja concurrencia automáticamente (una goroutine por request), que es como se cumple el requisito del enunciado de soportar múltiples peticiones simultáneas.

---

### `udp/forwarder.go` — cliente UDP

Función única: `ForwardDNSQuery(query []byte, upstreamAddr string, timeoutMs int) ([]byte, error)`

Flujo:
1. Abre conexión UDP hacia la dirección indicada (normalmente 8.8.8.8:53)
2. Pone deadline de 5 segundos
3. Escribe los bytes del query
4. Lee la respuesta en buffer de 4096 bytes
5. Devuelve los bytes recibidos

No interpreta nada — solo transporta bytes. No sabe que son paquetes DNS.

---

### `firebase/client.go` — traductor de Firestore

**El problema:** Firestore no devuelve JSON normal. Devuelve cada valor envuelto en su tipo:
```json
{ "fields": { "type": { "stringValue": "single" }, "ip": { "stringValue": "10.0.0.1" } } }
```

Este archivo traduce ese formato propietario a structs Go normales.

**Tipos definidos:**
- `DNSRecord` — representa un registro de la colección `dns_records`. Tiene campos para los 5 tipos (single, multi, weight, geo, round-trip); el que no aplica queda vacío.
- `WeightedIP` — IP + peso numérico (para tipo weight)
- `GeoIP` — país + lista de IPs (para tipo geo)
- `IPHealth` — estado de salud de una IP con votos por checker

**Funciones públicas:**
- `NewClient(projectID, apiKey)` — crea cliente con timeout HTTP de 5s
- `DomainExists(domain)` — solo mira si el documento existe (200 vs 404), no lo descarga completo
- `GetDNSRecord(domain)` — descarga y parsea el documento completo
- `GetIPHealth(ip)` — obtiene si una IP está marcada como healthy; si no hay registro, asume healthy

**Por qué el timeout de 5s:** sin él, si Firebase no responde, el servidor DNS entero se cuelga esperando indefinidamente.

---

### `handlers/exists.go` — GET /api/exists

```
GET /api/exists?domain=single.test.local
→ {"exists": true}

GET /api/exists?domain=no-existe.com
→ {"exists": false}

GET /api/exists           (sin parámetro)
→ 400 {"error": "parametro domain requerido"}
```

El Interceptor usa este endpoint antes de intentar resolver localmente. Si la respuesta es `false`, el Interceptor sabe que debe reenviar el paquete sin intentar buscar en Firebase.

Los errores internos de Firebase se loguean en el servidor pero no se exponen al cliente (no se filtran detalles internos).

---

### `handlers/dns_resolver.go` — POST /api/dns_resolver

```
POST /api/dns_resolver
Body: {"data": "<paquete DNS codificado en BASE64>"}
→ {"data": "<respuesta DNS codificada en BASE64>"}
```

**Por qué BASE64:** los paquetes DNS son binarios puros (bytes 0x00–0xFF). HTTP/JSON espera texto UTF-8 válido. BASE64 convierte bytes arbitrarios en caracteres seguros para texto.

Flujo interno:
1. Parsea el JSON y extrae `data`
2. Decodifica BASE64 → bytes crudos
3. Valida que tenga al menos 12 bytes (mínimo de un header DNS según RFC 1035)
4. Llama a `udp.ForwardDNSQuery` con esos bytes
5. Toma la respuesta UDP y la encodea en BASE64
6. Devuelve `{"data": "<base64>"}`

---

## Flujo completo de una petición

```
Interceptor                    DNS API                     8.8.8.8
    │                             │                            │
    │  POST /api/dns_resolver     │                            │
    │  {"data": "BASE64..."}  ───►│                            │
    │                             │  decode BASE64             │
    │                             │  → bytes DNS crudos        │
    │                             │                            │
    │                             │  UDP query ───────────────►│
    │                             │  UDP response ◄────────────│
    │                             │                            │
    │                             │  encode BASE64             │
    │  {"data": "BASE64..."}  ◄───│                            │
    │  decode BASE64              │                            │
    │  → respuesta al cliente DNS │                            │
```

---

## Endpoints

| Método | Ruta | Quién lo usa | Para qué |
|--------|------|--------------|----------|
| GET | `/api/exists?domain=` | DNS Interceptor | Verificar si un dominio tiene registro en Firebase |
| POST | `/api/dns_resolver` | DNS Interceptor | Reenviar paquete DNS binario a 8.8.8.8 |
| GET | `/health` | Docker | Verificar que el contenedor está vivo |

---

## Lo que el DNS API NO hace

- No aplica la lógica de los 5 tipos de registro (single, multi, weight, geo, round-trip) — eso es responsabilidad del Interceptor
- No recibe paquetes UDP directamente del cliente DNS — eso es el Interceptor en puerto 53
- No marca IPs como healthy/unhealthy — eso es el Health Checker
