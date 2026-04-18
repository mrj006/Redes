# Proyecto 1 — DNS API

**Tecnológico de Costa Rica — Bases de Datos II (IC 4302)**
**Primer Semestre 2026**
**Integrante:** Raúl Sanabria Marroquín

---

## Tabla de contenidos

1. [Descripción del componente](#1-descripción-del-componente)
2. [Arquitectura](#2-arquitectura)
3. [Tecnologías utilizadas](#3-tecnologías-utilizadas)
4. [Estructura del código](#4-estructura-del-código)
5. [Instrucciones de ejecución](#5-instrucciones-de-ejecución)
6. [Variables de entorno](#6-variables-de-entorno)
7. [Endpoints disponibles](#7-endpoints-disponibles)
8. [Pruebas realizadas](#8-pruebas-realizadas)
9. [Recomendaciones](#9-recomendaciones)
10. [Conclusiones](#10-conclusiones)

---

## 1. Descripción del componente

El DNS API es una API REST implementada en Go que actúa como intermediario entre el DNS Interceptor (C++) y el resto del sistema. Su rol principal es:

- Consultar Firebase Firestore para determinar si un dominio tiene registro propio.
- Reenviar paquetes DNS binarios a un servidor DNS externo (por defecto 8.8.8.8) cuando no existe registro local.
- Exponer endpoints de escritura y lectura para que el Health Checker registre resultados de salud y para que la DNS UI administre registros.

El componente no implementa lógica de resolución DNS por tipo de registro. Esa lógica es responsabilidad del DNS Interceptor. El DNS API se limita a proveer los datos necesarios para que el Interceptor tome sus decisiones.

---

## 2. Arquitectura

```
DNS Client
    |
    v (UDP/53)
DNS Interceptor (C++)
    |
    |-- GET /api/exists?domain=       Verificar si el dominio existe
    |-- GET /api/record?domain=       Obtener el registro completo
    |-- GET /api/ip_health?ip=        Verificar si una IP está healthy
    |-- GET /api/ip_to_country/lookup?ip=  Lookup país por IP
    |-- POST /api/dns_resolver        Reenviar paquete DNS binario
    v
DNS API (Go / Gin) ──────────────────> Firebase Firestore
    ^                                        (dns_records,
    |                                         ip_health,
    |-- POST /api/ip_health                   health_checkers,
    |-- POST /api/checkers                    ip_to_country)
    |
Health Checker (C)
    ^
    |-- GET/POST/PUT/DELETE /api/records
    |-- GET/POST/PUT/DELETE /api/ip_to_country
    |
DNS UI (React)
```

**Flujo de una consulta estándar:**

```
DNS Interceptor                    DNS API                     8.8.8.8
    |                                  |                           |
    | GET /api/exists?domain=foo   --> |                           |
    | <-- {"exists": true}             |                           |
    |                                  |                           |
    | GET /api/record?domain=foo   --> |                           |
    | <-- {"type":"single","ip":"..."}|                           |
    |                                  |                           |
    | (si no existe o IP unhealthy)    |                           |
    | POST /api/dns_resolver        -->|                           |
    |  {"data": "<BASE64>"}            | UDP query  ------------> |
    |                                  | UDP response <---------- |
    | <-- {"data": "<BASE64>"}         |                           |
```

---

## 3. Tecnologías utilizadas

| Tecnología | Versión | Uso |
|---|---|---|
| Go | 1.22 | Lenguaje principal del DNS API |
| Gin | 1.9.1 | Framework HTTP para las rutas REST |
| Firebase Firestore | REST API | Almacenamiento de registros DNS |
| Docker | 24+ | Contenedorización del servicio |
| Docker Compose | 2+ | Orquestación local del sistema completo |

---

## 4. Estructura del código

```
dns-api/
├── main.go                   Punto de entrada, registro de todas las rutas
├── Dockerfile                Build multi-etapa (builder + runtime alpine)
├── go.mod                    Módulo Go con dependencias
├── firebase/
│   └── client.go             Cliente Firestore REST: tipos y todas las operaciones CRUD
├── udp/
│   └── forwarder.go          Cliente UDP para reenviar paquetes DNS a 8.8.8.8
├── handlers/
│   ├── exists.go             GET /api/exists
│   ├── dns_resolver.go       POST /api/dns_resolver
│   ├── record.go             GET /api/record
│   ├── ip_health.go          GET y POST /api/ip_health
│   ├── checkers.go           POST /api/checkers
│   ├── records_crud.go       GET/POST/PUT/DELETE /api/records
│   └── ip_to_country.go      GET/POST/PUT/DELETE /api/ip_to_country
└── tests/
    ├── forwarder_test.go
    ├── firebase_client_test.go
    ├── exists_test.go
    ├── dns_resolver_test.go
    ├── record_test.go
    ├── ip_health_test.go
    ├── checkers_test.go
    ├── records_crud_test.go
    └── ip_to_country_test.go
```

**Decisiones de diseño:**

- Cada handler vive en su propio archivo. Esto mantiene la responsabilidad única y facilita encontrar el código de cada endpoint.
- El cliente Firebase (`client.go`) encapsula toda la lógica de serialización del formato propietario de Firestore. Los handlers no saben que los datos vienen de Firestore.
- El módulo `udp/forwarder.go` no interpreta paquetes DNS. Solo transporta bytes. Esto mantiene la separación entre transporte y protocolo.
- Ningún valor está quemado en el código. Toda configuración se inyecta via variables de entorno.

---

## 5. Instrucciones de ejecución

### Requisitos previos

- Docker 24+ instalado
- Docker Compose v2+
- Acceso a internet (para descargar imágenes y conectar con Firebase)

### Paso 1: Clonar el repositorio

```bash
git clone git@github-marroquin:IsraelHerreraC/2026-01-IC7602.git
cd 2026-01-IC7602/P1
```

### Paso 2: Configurar variables de entorno

Crear el archivo `.env` en la carpeta `P1/` (o editar el existente):

```bash
# Firebase
FIREBASE_PROJECT_ID=dns-p1-redes
FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8
FIREBASE_SERVICE_ACCOUNT_PATH=/app/firebase-service-account.json

# DNS API
DNS_API_URL=http://dns-api:8080
UPSTREAM_DNS=8.8.8.8
DNS_API_PORT=8080

# DNS Interceptor
INTERCEPTOR_PORT=53

# Health Checker
HEALTH_CHECK_INTERVAL=60
CHECKER_ID=checker-1
CHECKER_LAT=9.9281
CHECKER_LON=-84.0907
CHECKER_COUNTRY=CR
CHECKER_CITY="San Jose"

# DNS UI
DNS_UI_PORT=3000
```

### Paso 3: Levantar el sistema completo

```bash
docker compose up --build
```

Para correr en background:

```bash
docker compose up --build -d
```

### Paso 4: Verificar que el DNS API está corriendo

```bash
curl http://localhost:8080/health
# Respuesta esperada: {"status":"ok"}
```

### Paso 5: Verificar que los registros DNS están cargados

```bash
curl http://localhost:8080/api/records
# Respuesta esperada: {"records":{...}}
```

Si la colección `dns_records` está vacía, poblar Firebase con el script de seed:

```bash
cd P1/firebase
python3 seed.py
```

### Detener el sistema

```bash
docker compose down
```

### Construir y probar solo el DNS API

```bash
# Build de la imagen
docker build -t dns-api:local ./dns-api

# Correr solo el DNS API
docker run -d --name dns-api \
  -e FIREBASE_PROJECT_ID=dns-p1-redes \
  -e FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8 \
  -e UPSTREAM_DNS=8.8.8.8 \
  -p 8080:8080 \
  dns-api:local

# Verificar
curl http://localhost:8080/health

# Detener
docker rm -f dns-api
```

---

## 6. Variables de entorno

| Variable | Requerida | Default | Descripción |
|---|---|---|---|
| `FIREBASE_PROJECT_ID` | Si | — | ID del proyecto Firebase |
| `FIREBASE_API_KEY` | Si | — | API Key de Firebase |
| `UPSTREAM_DNS` | No | `8.8.8.8` | Servidor DNS externo para reenvío |
| `PORT` | No | `8080` | Puerto en que escucha el API |

Si `FIREBASE_PROJECT_ID` o `FIREBASE_API_KEY` no están definidas, el servidor termina inmediatamente con un mensaje de error.

---

## 7. Endpoints disponibles

### Para el DNS Interceptor

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/exists?domain=<dominio>` | Verifica si el dominio tiene registro en Firebase |
| GET | `/api/record?domain=<dominio>` | Retorna el registro DNS completo |
| GET | `/api/ip_health?ip=<ip>` | Verifica si una IP está marcada como healthy |
| GET | `/api/ip_to_country/lookup?ip=<ip>` | Retorna el código de país para una IP según los bloques CIDR registrados |
| POST | `/api/dns_resolver` | Reenvía un paquete DNS binario (BASE64) a 8.8.8.8 y retorna la respuesta |

**Ejemplo — GET /api/exists:**
```bash
curl "http://localhost:8080/api/exists?domain=single.test.local"
# {"exists":true}
```

**Ejemplo — GET /api/record:**
```bash
curl "http://localhost:8080/api/record?domain=weight.test.local"
# {"type":"weight","weighted_ips":[{"ip":"10.0.0.1","weight":70},{"ip":"10.0.0.2","weight":30}]}
```

**Ejemplo — POST /api/dns_resolver:**
```bash
curl -X POST http://localhost:8080/api/dns_resolver \
  -H "Content-Type: application/json" \
  -d '{"data":"AAABAAABAAAAAAAGZ29vZ2xlA2NvbQAAAQAB"}'
# {"data":"<respuesta BASE64>"}
```

---

### Para el Health Checker

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/ip_health` | Registra el resultado de un health check para una IP |
| POST | `/api/checkers` | Registra o actualiza la ubicación de un checker |

**Ejemplo — POST /api/ip_health:**
```bash
curl -X POST http://localhost:8080/api/ip_health \
  -H "Content-Type: application/json" \
  -d '{"ip":"10.0.0.1","checker_id":"checker-1","healthy":true,"latency_ms":12.5}'
# {"ok":true}
```

**Ejemplo — POST /api/checkers:**
```bash
curl -X POST http://localhost:8080/api/checkers \
  -H "Content-Type: application/json" \
  -d '{"checker_id":"checker-1","lat":9.9281,"lon":-84.0907,"country":"CR","city":"San Jose"}'
# {"ok":true}
```

---

### Para la DNS UI

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/records` | Lista todos los registros DNS |
| POST | `/api/records` | Crea un registro DNS |
| PUT | `/api/records/:domain` | Actualiza un registro DNS |
| DELETE | `/api/records/:domain` | Elimina un registro DNS |
| GET | `/api/ip_to_country` | Lista todas las entradas IP-to-Country |
| POST | `/api/ip_to_country` | Crea una entrada IP-to-Country |
| PUT | `/api/ip_to_country/:cidr` | Actualiza una entrada (CIDR con `~` en vez de `/`) |
| DELETE | `/api/ip_to_country/:cidr` | Elimina una entrada (CIDR con `~` en vez de `/`) |

**Ejemplo — POST /api/records (tipo geo):**
```bash
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{
    "domain": "geo.test.local",
    "type": "geo",
    "geo_ips": [
      {"country": "CR", "ips": ["10.0.1.1", "10.0.1.2"]},
      {"country": "US", "ips": ["10.0.2.1"]}
    ]
  }'
# {"ok":true,"domain":"geo.test.local"}
```

**Nota sobre CIDR en URLs:** Gin no acepta `/` en parámetros de ruta. Por eso los CIDRs usan `~` como separador en la URL. Por ejemplo, para el CIDR `10.0.0.0/8` la URL es `10.0.0.0~8`.

```bash
curl -X DELETE http://localhost:8080/api/ip_to_country/10.0.0.0~8
```

---

### Sistema

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Health check del contenedor |

---

## 8. Pruebas realizadas

El DNS API cuenta con 27 pruebas unitarias e integración que cubren todos los endpoints y la lógica del cliente Firebase.

### Correr todas las pruebas

```bash
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID=dns-p1-redes \
  -e FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8 \
  -v $(pwd)/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -v
```

**Salida esperada:**

```
=== RUN   TestCheckersHandler_RegistersChecker
--- PASS: TestCheckersHandler_RegistersChecker (0.38s)
=== RUN   TestCheckersHandler_Returns400WithoutCheckerID
--- PASS: TestCheckersHandler_Returns400WithoutCheckerID (0.00s)
=== RUN   TestDNSResolverHandler_ForwardsAndReturnsBase64Response
--- PASS: TestDNSResolverHandler_ForwardsAndReturnsBase64Response (0.07s)
...
PASS
ok  dns-api/tests  6.131s
```

---

### Detalle de pruebas por componente

#### UDP Forwarder

| Prueba | Qué verifica |
|---|---|
| `TestForwardDNSQuery_ReturnsResponse` | Envía query DNS real de google.com a 8.8.8.8, verifica que la respuesta tenga el bit QR=1 y al menos 12 bytes |

**Pasos para reproducir:**
```bash
docker run --rm --network host \
  -v $(pwd)/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -run TestForwardDNSQuery -v
```

---

#### Firebase Client

| Prueba | Qué verifica |
|---|---|
| `TestDomainExists_ReturnsFalseForUnknownDomain` | Dominio inexistente retorna `false` |
| `TestGetDNSRecord_ReturnsSingleRecord` | `single.test.local` devuelve tipo `single` |
| `TestListDNSRecords_ReturnsAllRecords` | `ListDNSRecords` retorna al menos un registro |
| `TestUpsertAndDeleteDNSRecord` | Crear, verificar existencia, y eliminar un registro |
| `TestUpdateIPHealthVote` | Registrar voto healthy y verificar que el campo `healthy` es `true` |
| `TestGetCountryForIP_ReturnsCountry` | IP `10.0.0.5` cae en CIDR `10.0.0.0/8` → country `CR` |
| `TestUpsertAndDeleteIPToCountry` | Crear CIDR `192.168.99.0/24` → lookup → eliminar |

**Pasos para reproducir:**
```bash
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID=dns-p1-redes \
  -e FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8 \
  -v $(pwd)/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -run "TestDomainExists|TestGetDNSRecord|TestListDNS|TestUpsertAndDelete|TestUpdateIPHealth|TestGetCountry" -v
```

---

#### Handlers — Interceptor

| Prueba | Qué verifica |
|---|---|
| `TestExistsHandler_ReturnsTrueForKnownDomain` | `single.test.local` → `{"exists":true}` |
| `TestExistsHandler_ReturnsFalseForUnknownDomain` | Dominio inexistente → `{"exists":false}` |
| `TestExistsHandler_ReturnsBadRequestWithoutDomain` | Sin parámetro → 400 |
| `TestRecordHandler_ReturnsSingleRecord` | `single.test.local` → 200, campo `type` = `single` |
| `TestRecordHandler_Returns404ForUnknownDomain` | Dominio inexistente → 404 |
| `TestRecordHandler_Returns400WithoutDomain` | Sin parámetro → 400 |
| `TestIPHealthGetHandler_ReturnsHealthForKnownIP` | IP existente → 200, campo `healthy` presente |
| `TestIPHealthGetHandler_Returns400WithoutIP` | Sin parámetro → 400 |
| `TestDNSResolverHandler_ForwardsAndReturnsBase64Response` | Paquete BASE64 válido → respuesta BASE64 |
| `TestDNSResolverHandler_ReturnsBadRequestWithoutData` | Sin campo `data` → 400 |

**Pasos para reproducir:**
```bash
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID=dns-p1-redes \
  -e FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8 \
  -v $(pwd)/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... \
  -run "TestExistsHandler|TestRecordHandler|TestIPHealthGetHandler|TestDNSResolverHandler" -v
```

---

#### Handlers — Health Checker

| Prueba | Qué verifica |
|---|---|
| `TestIPHealthPostHandler_AcceptsVote` | Voto con todos los campos → 200 |
| `TestIPHealthPostHandler_Returns400WithoutFields` | Body vacío → 400 |
| `TestCheckersHandler_RegistersChecker` | Registro válido → 200 |
| `TestCheckersHandler_Returns400WithoutCheckerID` | Body vacío → 400 |

**Pasos para reproducir:**
```bash
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID=dns-p1-redes \
  -e FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8 \
  -v $(pwd)/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... \
  -run "TestIPHealthPostHandler|TestCheckersHandler" -v
```

---

#### Handlers — DNS UI

| Prueba | Qué verifica |
|---|---|
| `TestListRecordsHandler_ReturnsList` | Respuesta 200 con campo `records` |
| `TestCreateUpdateDeleteRecord` | Crear → actualizar → eliminar un registro |
| `TestListIPToCountryHandler_ReturnsList` | Respuesta 200 con campo `entries` |
| `TestLookupIPToCountryHandler_ReturnsCountry` | IP `10.0.0.5` → `country: CR` |
| `TestCreateUpdateDeleteIPToCountry` | Crear → actualizar → eliminar CIDR `172.30.0.0/16` |

**Pasos para reproducir:**
```bash
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID=dns-p1-redes \
  -e FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8 \
  -v $(pwd)/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... \
  -run "TestListRecordsHandler|TestCreateUpdateDeleteRecord|TestListIPToCountry|TestLookupIPToCountry|TestCreateUpdateDeleteIPToCountry" -v
```

---

### Prueba manual con curl — flujo completo

Esta prueba verifica el flujo completo de creación, consulta y eliminación de un registro DNS via los endpoints HTTP.

```bash
# 1. Crear registro
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"prueba.manual.local","type":"single","ip":"10.50.0.1"}'
# Esperado: {"ok":true,"domain":"prueba.manual.local"}

# 2. Verificar que existe
curl "http://localhost:8080/api/exists?domain=prueba.manual.local"
# Esperado: {"exists":true}

# 3. Obtener el registro
curl "http://localhost:8080/api/record?domain=prueba.manual.local"
# Esperado: {"type":"single","ip":"10.50.0.1",...}

# 4. Eliminar
curl -X DELETE http://localhost:8080/api/records/prueba.manual.local
# Esperado: {"ok":true}

# 5. Verificar que ya no existe
curl "http://localhost:8080/api/exists?domain=prueba.manual.local"
# Esperado: {"exists":false}
```

---

## 9. Recomendaciones

1. **Usar `nslookup` o `dig` para probar el sistema completo.** Una vez que el DNS Interceptor esté corriendo en puerto 53, `nslookup single.test.local <IP-del-contenedor>` es la prueba más directa de que todo el pipeline funciona.

2. **Levantar el DNS API primero antes que el Interceptor.** El Interceptor depende del API en su startup. Docker Compose usa `depends_on`, pero el healthcheck del API (`GET /health`) debe responder antes de que el Interceptor empiece a recibir queries.

3. **No usar el puerto 53 en Linux sin deshabilitar `systemd-resolved` primero.** En Ubuntu/Debian, el servicio `systemd-resolved` ocupa el puerto 53 por defecto. Para liberarlo: `sudo systemctl disable systemd-resolved && sudo systemctl stop systemd-resolved`. Esto es necesario para correr el Interceptor localmente fuera de Docker.

4. **Poblar la colección `ip_to_country` antes de probar el tipo `geo`.** Sin esos datos el lookup retorna país vacío y el Interceptor no puede hacer geo-routing. Usar el script `firebase/seed.py` o los endpoints POST del API.

5. **Las IPs en los registros `round-trip` deben tener votos en `ip_health` para que el Health Checker tenga información de latencia.** Si el Health Checker no ha corrido todavía, el Interceptor no tendrá latencias reales con qué comparar.

6. **Usar `docker compose logs -f dns-api` para ver los logs del API en tiempo real.** Cada request queda registrado con método, ruta y código de respuesta, lo cual facilita mucho el debug de integración.

7. **El cliente Firebase tiene timeout de 5 segundos en cada request.** Si Firebase no responde en ese tiempo, el request al DNS API falla con 500 o 502. Verificar la conexión a internet y las credenciales si los logs muestran timeouts frecuentes.

8. **No mezclar el puerto 8080 con otros servicios en desarrollo local.** Si otro servicio ya usa el 8080, cambiar `DNS_API_PORT` en el `.env` antes de levantar.

9. **Para pruebas de rendimiento, Gin maneja concurrencia automáticamente** via goroutines — una por request. No es necesario implementar ningún pool de threads. Sin embargo, el cuello de botella real son las llamadas a Firebase, que tienen latencia de red.

10. **Mantener el archivo `.env` fuera del repositorio.** Las credenciales de Firebase no deben commitearse. Verificar que `.env` está en `.gitignore` antes de hacer push.

11. **Para agregar un nuevo tipo de registro DNS:** solo se necesita modificar `firebase/client.go` en la función `parseFirestoreDoc` para parsear los nuevos campos, y `dnsRecordToFirestore` para serializarlos. Los handlers no necesitan cambios.

12. **El flag `*bool` en el campo `Healthy` del POST /api/ip_health es intencional.** Si se usara `bool`, Gin no podría distinguir entre un campo ausente y un campo con valor `false`. El puntero permite que `binding:"required"` funcione correctamente.

---

## 10. Conclusiones

1. **Go es una elección adecuada para una API REST de alto rendimiento.** Su modelo de concurrencia basado en goroutines permite manejar múltiples requests simultáneos sin configuración adicional, cumpliendo el requisito del enunciado de soportar múltiples peticiones concurrentes.

2. **La separación entre el DNS Interceptor y el DNS API simplifica considerablemente el desarrollo.** Cada componente tiene una responsabilidad única: el API maneja persistencia y reenvío, el Interceptor maneja el protocolo DNS. Esto permite desarrollar y probar cada uno de forma independiente.

3. **Firebase Firestore con la REST API es funcional pero tiene limitaciones.** El formato propietario de los documentos (con tipos anidados como `{"stringValue": "..."}`) requiere serialización manual en ambas direcciones. Una librería cliente oficial simplificaría esto.

4. **Las pruebas de integración contra Firebase real son más confiables que los mocks para este tipo de sistema.** Los mocks habrían ocultado problemas reales de serialización, como el manejo del formato de Firestore o los casos de documentos vacíos.

5. **Docker multi-stage build reduce el tamaño de la imagen significativamente.** El binario Go compilado en una imagen `golang:1.22-alpine` y copiado a una imagen base `alpine:3.19` resulta en una imagen de aproximadamente 15MB, comparado con los ~300MB de una imagen con el toolchain completo.

6. **El encoding BASE64 para paquetes DNS binarios es una solución simple y efectiva.** Permite transportar bytes arbitrarios sobre HTTP/JSON sin problemas de encoding. La única consideración es el overhead de ~33% en tamaño, que es insignificante para paquetes DNS que raramente superan los 512 bytes.

7. **La validación mínima de 12 bytes para paquetes DNS (RFC 1035) evita errores difíciles de debuggear.** Un paquete DNS malformado que llegara al UDP forwarder podría causar timeouts o respuestas incorrectas que serían difíciles de rastrear.

8. **El timeout de 5 segundos en el cliente HTTP de Firebase es crítico.** Sin él, un Firebase no disponible colgaría indefinidamente todos los requests al DNS API, haciendo que el sistema entero dejara de responder.

9. **La convención de usar `~` en lugar de `/` para CIDRs en URLs es un workaround necesario pero debe documentarse claramente.** Gin no acepta `/` en parámetros de ruta porque los interpreta como separadores de segmento. Esta restricción no es obvia para los clientes del API.

10. **El patrón de mayoría simple para health voting es apropiado para el alcance del proyecto.** Con múltiples checkers en distintas regiones, una IP necesita más votos positivos que negativos para considerarse healthy. Esto maneja bien los falsos negativos de un checker con problemas de red.

11. **La arquitectura del proyecto demuestra cómo DNS puede funcionar sobre infraestructura moderna.** Los registros tipo `geo` y `round-trip` son análogos a las funcionalidades que servicios como AWS Route 53 o Cloudflare ofrecen en producción — distribución geográfica y routing por latencia.

12. **El script `seed.py` es esencial para el desarrollo.** Sin datos iniciales en Firebase, la mayoría de los tests de integración fallarían o serían inconclusos. Tener un script de seed reproducible garantiza que el estado inicial sea consistente en cualquier entorno.
