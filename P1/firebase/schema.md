# Esquema Firestore — P1 DNS System

## Descripción general

El esquema de Firestore para el P1 DNS System está organizado en 4 colecciones principales que soportan un sistema de resolución DNS avanzado con capacidades de health checking, geolocalización y balanceo de carga.

---

## Colecciones

### 1. `dns_records`

Almacena registros DNS personalizados para dominios. Cada documento representa un dominio y su configuración de resolución.

**ID del documento:** `{domain}` (ej: `google.com`, `api.example.org`)

**Campos según tipo de registro:**

#### Tipo `single`
Retorna una sola IP para todas las consultas.

```json
{
  "domain": "mail.example.com",
  "type": "single",
  "ip": "192.168.1.10",
  "health_check": {
    "type": "http",
    "timeout_ms": 5000,
    "retries": 3,
    "interval_s": 30,
    "path": "/health",
    "expected_codes": [200, 204]
  }
}
```

#### Tipo `multi`
Retorna múltiples IPs en orden round-robin cíclico.

```json
{
  "domain": "api.example.com",
  "type": "multi",
  "ips": ["10.0.0.1", "10.0.0.2", "10.0.0.3"],
  "health_check": {
    "type": "tcp",
    "timeout_ms": 3000,
    "retries": 2,
    "interval_s": 60,
    "path": null,
    "expected_codes": null
  }
}
```

#### Tipo `weight`
Retorna IPs según distribución probabilística por peso.

```json
{
  "domain": "lb.example.com",
  "type": "weight",
  "weighted_ips": [
    {"ip": "10.0.0.1", "weight": 50},
    {"ip": "10.0.0.2", "weight": 30},
    {"ip": "10.0.0.3", "weight": 20}
  ],
  "health_check": {
    "type": "http",
    "timeout_ms": 5000,
    "retries": 3,
    "interval_s": 30,
    "path": "/status",
    "expected_codes": [200]
  }
}
```

#### Tipo `round-trip`
Retorna la IP con menor latencia según los health checkers más cercanos al cliente.

```json
{
  "domain": "cdn.example.com",
  "type": "round-trip",
  "ips": ["10.0.0.1", "10.0.0.2", "10.0.0.3"],
  "health_check": {
    "type": "icmp",
    "timeout_ms": 2000,
    "retries": 1,
    "interval_s": 15,
    "path": null,
    "expected_codes": null
  }
}
```

#### Tipo `geo`
Retorna IP según el país del cliente (geolocalización).

```json
{
  "domain": "geo.example.com",
  "type": "geo",
  "geo_ips": [
    {"country": "US", "ips": ["10.0.0.1", "10.0.0.2"]},
    {"country": "MX", "ips": ["10.0.0.3"]},
    {"country": "CO", "ips": ["10.0.0.4", "10.0.0.5"]},
    {"country": "default", "ips": ["10.0.0.6"]}
  ],
  "health_check": {
    "type": "http",
    "timeout_ms": 5000,
    "retries": 3,
    "interval_s": 30,
    "path": "/api/health",
    "expected_codes": [200, 201]
  }
}
```

**Subcampo `health_check`:**
- `type`: "http" | "tcp" | "icmp" (protocolo de health check)
- `timeout_ms`: Timeout en milisegundos (rango: 1000–30000)
- `retries`: Número de reintentos (1–5)
- `interval_s`: Intervalo entre checks en segundos (mínimo 15, máximo 300)
- `path`: Path HTTP para health check (null si no aplica)
- `expected_codes`: Array de códigos HTTP aceptables (null si no aplica)

---

### 2. `ip_health`

Almacena el estado de salud de cada IP monitoreada. Mantiene un registro de si la IP es saludable y las métricas de latencia reportadas por cada health checker.

**ID del documento:** `{ip}` (ej: `10.0.0.1`)

```json
{
  "ip": "10.0.0.1",
  "healthy": true,
  "votes": {
    "checker_us-west-1": true,
    "checker_eu-west-1": false,
    "checker_sa-north-1": true
  },
  "latency_ms": {
    "checker_us-west-1": 45,
    "checker_eu-west-1": 120,
    "checker_sa-north-1": 89
  },
  "last_checked": "2026-04-17T14:35:22.123Z"
}
```

**Campos:**
- `ip`: Dirección IP (string)
- `healthy`: Booleano que indica si la mayoría de checkers reportan que está saludable
- `votes`: Map de `checker_id` → booleano. Cada health checker reporta su propio voto.
- `latency_ms`: Map de `checker_id` → milisegundos. Almacena la latencia más reciente medida por cada checker.
- `last_checked`: ISO 8601 timestamp de la última actualización.

**Lógica simple:**
- Si más de la mitad de los votos en `votes` son `true`, entonces `healthy = true`.
- Se actualiza cada vez que un health checker reporta su medición.

---

### 3. `ip_to_country`

Mapeo de rangos CIDR a países para soporte de geolocalización. Permite resolver el país de origen de una IP.

**ID del documento:** `{CIDR con _ en lugar de /}` (ej: `192.168.1.0_24`, `10.0.0.0_16`)

```json
{
  "cidr": "192.168.1.0/24",
  "country": "US",
  "lat": 37.7749,
  "lon": -122.4194
}
```

```json
{
  "cidr": "200.1.0.0/16",
  "country": "CO",
  "lat": 4.7110,
  "lon": -74.0721
}
```

```json
{
  "cidr": "187.160.0.0/13",
  "country": "MX",
  "lat": 19.4326,
  "lon": -99.1332
}
```

**Campos:**
- `cidr`: Rango CIDR (string, ej: "192.168.1.0/24"). Almacenado en el documento como campo de referencia.
- `country`: Código ISO 3166-1 alpha-2 (ej: "US", "CO", "MX", "ES")
- `lat`: Latitud (float) del centro aproximado del rango
- `lon`: Longitud (float) del centro aproximado del rango

**Nota de diseño:**
- Los IDs de documentos usan `_` en lugar de `/` porque Firestore no permite `/` en IDs de documentos.
- Ejemplo: CIDR `192.168.1.0/24` → ID de documento `192.168.1.0_24`
- Al consultar, convertir la IP del cliente a rango CIDR y buscar documentos con prefijo coincidente.

---

### 4. `health_checkers`

Registro de health checkers activos en el sistema. Cada checker reporta su ubicación geográfica para optimizar búsquedas de latencia mínima (round-trip).

**ID del documento:** `{checker_id}` (ej: `checker_us-west-1`, `checker_eu-west-1`, `checker_sa-north-1`)

```json
{
  "checker_id": "checker_us-west-1",
  "lat": 37.7749,
  "lon": -122.4194,
  "country": "US",
  "city": "San Francisco",
  "last_seen": "2026-04-17T14:35:22.123Z"
}
```

```json
{
  "checker_id": "checker_eu-west-1",
  "lat": 53.3498,
  "lon": -6.2603,
  "country": "IE",
  "city": "Dublin",
  "last_seen": "2026-04-17T14:33:15.456Z"
}
```

**Campos:**
- `checker_id`: Identificador único del checker (string)
- `lat`: Latitud (float) de la ubicación del checker
- `lon`: Longitud (float) de la ubicación del checker
- `country`: Código ISO 3166-1 alpha-2 (ej: "US", "IE", "CO")
- `city`: Nombre de la ciudad (string)
- `last_seen`: ISO 8601 timestamp de la última conexión/heartbeat

---

## Notas de diseño

### Estructura de `dns_records`

Cada tipo de registro DNS soporta un patrón de resolución diferente:

- **single:** Utiliza un único campo `ip`. Es el tipo más simple.
- **multi:** Usa un array `ips`. El interceptor mantiene un índice de round-robin para iterar en orden.
- **weight:** Usa un array `weighted_ips` con pares `{ip, weight}`. El interceptor genera un número aleatorio y distribuye probabilísticamente.
- **round-trip:** Usa un array `ips`. El interceptor consulta `ip_health` para cada IP, busca el health checker más cercano al cliente (geográficamente), obtiene su latencia y retorna la IP con la latencia más baja.
- **geo:** Usa un array `geo_ips` con pares `{country, ips}`. El interceptor obtiene el país del cliente vía `ip_to_country`, busca en el array `geo_ips` y selecciona aleatoriamente una IP del país. Si el país no existe, usa la entrada "default".

El subcampo `health_check` es obligatorio en todos los tipos e indica cómo el Health Checker debe monitorear la salud de las IPs asociadas.

### Lógica de `ip_health`

El campo `healthy` es un booleano derivado calculado a partir de `votes`:

```
healthy = (número de true en votes) > (número de false en votes)
```

Cuando el DNS API o el Interceptor necesita decidir si enviar una IP:

1. Consulta `ip_health/{ip}` en Firestore.
2. Si `healthy == true`, la IP es elegible.
3. Si `healthy == false`, el Interceptor reenvía la consulta al DNS API (que hace forward a 8.8.8.8).

Cada health checker reporta independientemente su voto y latencia. Los campos `votes` y `latency_ms` son maps para permitir múltiples checkers reportando simultáneamente.

### Rango CIDR con `_` en lugar de `/`

Firestore no permite `/` en IDs de documentos. Para soportar búsquedas de geolocalización:

1. La IP del cliente (ej: `192.168.1.50`) se convierte a rango CIDR (ej: `192.168.1.0/24`).
2. Se sustituye `/` por `_` (ej: `192.168.1.0_24`).
3. Se busca en Firestore con ese ID (o mediante prefijo si se usa un índice compuesto).

Alternativamente, se puede almacenar el rango como un campo adicional y indexar por rango comenzando (start) y rango terminando (end) como números enteros.

### Latencias en milisegundos

Todos los valores de latencia en `ip_health.latency_ms` están en **milisegundos** para consistencia y precisión. Los timeouts en `dns_records.health_check.timeout_ms` también están en milisegundos.

Ejemplo:
- Latencia: `45` → 45 milisegundos
- Timeout: `5000` → 5 segundos

---

## Índices recomendados

Para optimizar consultas frecuentes, crear índices compuestos en Firestore:

1. **`dns_records`**
   - Índice simple en `domain` (creado automáticamente por defecto).

2. **`ip_health`**
   - Índice simple en `ip` (creado automáticamente).
   - Índice simple en `healthy` (para consultas de estado).

3. **`ip_to_country`**
   - Índice simple en `country` (para filtros geográficos).

4. **`health_checkers`**
   - Índice simple en `country` (para búsquedas por región).
   - Índice simple en `last_seen` (para detectar checkers inactivos).

---

## Ejemplo de flujo de consulta DNS

### Caso 1: Consulta de tipo `multi`

```
Cliente → Interceptor: DNS query "api.example.com"
Interceptor → Firestore: GET dns_records/api.example.com
Firestore → Interceptor: {type: "multi", ips: ["10.0.0.1", "10.0.0.2"]}
Interceptor → Firestore: GET ip_health/10.0.0.1, GET ip_health/10.0.0.2
Firestore → Interceptor: {healthy: true}, {healthy: true}
Interceptor → Cliente: DNS response A record = 10.0.0.1 (o siguiente en ciclo)
```

### Caso 2: Consulta de tipo `geo`

```
Cliente (IP: 200.1.50.100) → Interceptor: DNS query "geo.example.com"
Interceptor → Firestore: GET dns_records/geo.example.com
Firestore → Interceptor: {type: "geo", geo_ips: [{country: "CO", ips: ["10.0.0.4"]}...]}
Interceptor: Convertir IP cliente a CIDR (200.1.0.0/16) → buscar documento
Interceptor → Firestore: GET ip_to_country/200.1.0.0_16
Firestore → Interceptor: {country: "CO"}
Interceptor selecciona IP del país "CO" aleatoriamente → 10.0.0.4
Interceptor → Firestore: GET ip_health/10.0.0.4
Firestore → Interceptor: {healthy: true}
Interceptor → Cliente: DNS response A record = 10.0.0.4
```

### Caso 3: Consulta de tipo `round-trip`

```
Cliente (desde ubicación "US") → Interceptor: DNS query "cdn.example.com"
Interceptor → Firestore: GET dns_records/cdn.example.com
Firestore → Interceptor: {type: "round-trip", ips: ["10.0.0.1", "10.0.0.2", "10.0.0.3"]}
Interceptor → Firestore: GET ip_health/10.0.0.1, GET ip_health/10.0.0.2, GET ip_health/10.0.0.3
Firestore → Interceptor: 
  {latency_ms: {checker_us-west-1: 45, ...}, healthy: true},
  {latency_ms: {checker_us-west-1: 120, ...}, healthy: true},
  {latency_ms: {checker_us-west-1: 60, ...}, healthy: true}
Interceptor: Busca checker más cercano al cliente (us-west-1)
Interceptor selecciona IP con latencia mínima desde ese checker → 10.0.0.1 (45 ms)
Interceptor → Cliente: DNS response A record = 10.0.0.1
```

---

## Versionado

- **Versión:** 1.0
- **Última actualización:** 2026-04-17
- **Estado:** Propuesta inicial para P1
