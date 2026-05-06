# Proyecto 1 — DNS System: DNS API, DNS Interceptor y Health Checker

**Tecnológico de Costa Rica — Redes (IC7602)**
**Primer Semestre 2026**
**Integrante:** Raúl Sanabria Marroquín

---

## Tabla de contenidos

1. [Descripción de los componentes](#1-descripción-de-los-componentes)
2. [Arquitectura](#2-arquitectura)
3. [Tecnologías utilizadas](#3-tecnologías-utilizadas)
4. [Estructura del código](#4-estructura-del-código)
5. [Instrucciones de ejecución](#5-instrucciones-de-ejecución)
6. [Variables de entorno](#6-variables-de-entorno)
7. [Endpoints disponibles](#7-endpoints-disponibles)
8. [Pruebas realizadas](#8-pruebas-realizadas)
9. [Recomendaciones](#9-recomendaciones)
10. [Conclusiones](#10-conclusiones)
11. [Health Checker (C)](#11-health-checker-c)

---

## 1. Descripción de los componentes

### DNS API (Go)

API REST que actúa como intermediario entre el DNS Interceptor y el resto del sistema. Sus responsabilidades son:

- Consultar Firebase Firestore para determinar si un dominio tiene registro propio.
- Reenviar paquetes DNS binarios a un servidor DNS externo (por defecto 8.8.8.8) cuando no existe registro local.
- Exponer endpoints de lectura para el DNS Interceptor y de escritura para el Health Checker y la DNS UI.

El DNS API no implementa lógica de resolución por tipo de registro. Esa responsabilidad pertenece al DNS Interceptor.

### DNS Interceptor (C++)

Servidor UDP en C++ que escucha en el puerto 5353 internamente (expuesto como NodePort 30053 en Kubernetes) e intercepta todas las consultas DNS antes de que lleguen a un resolver externo. Su lógica de decisión por paquete es:

1. Si el paquete es un query estándar (QR=0, OPCODE=0): extraer el dominio.
2. Consultar al DNS API si el dominio existe en Firebase.
3. Si existe: obtener el registro, seleccionar una IP según el tipo (`single`, `multi`, `weight`, `geo`, `round-trip`) y verificar que esté healthy.
4. Si no existe, o la IP está unhealthy: codificar el paquete en Base64 y enviarlo al DNS API para que lo reenvíe a 8.8.8.8.
5. Devolver la respuesta DNS al cliente original.

Cada paquete UDP se maneja en un thread separado (`std::thread::detach`) para atender múltiples clientes concurrentemente.

El tipo `round-trip` ahora usa latencias reales: el Interceptor consulta los checkers registrados (`GET /api/checkers`), encuentra el más cercano al cliente por coincidencia de país, y selecciona la IP con menor latencia medida por ese checker (`GET /api/ip_health?ip=X`).

### Health Checker (C)

Daemon en GNU C que lee todos los registros DNS via `GET /api/records`, extrae las IPs de cada registro junto con su configuración de health check, realiza las pruebas periódicamente y reporta resultados via `POST /api/ip_health`. Sus responsabilidades son:

- Registrarse al inicio con su ubicación geográfica via `POST /api/checkers`.
- Realizar health checks **TCP** (conexión con timeout configurable, soporte de retries).
- Realizar health checks **HTTP** (GET con verificación de código HTTP esperado, soporte de basic auth y path configurable).
- Medir la latencia de cada check y reportarla junto con el estado healthy/unhealthy.
- Correr en loop con intervalo configurable via `HEALTH_CHECK_INTERVAL`.

El Health Checker alimenta el sistema de votación de mayoría simple implementado en el DNS API: varias instancias en distintas regiones geográficas votan sobre el estado de cada IP, y el campo `healthy` del documento se actualiza automáticamente.

---

## 2. Arquitectura

```
DNS Client
    |
    v (UDP/53)
DNS Interceptor (C++)
    |
    |-- GET /api/exists?domain=           Verificar si el dominio existe
    |-- GET /api/record?domain=           Obtener el registro completo
    |-- GET /api/ip_health?ip=            Verificar si una IP está healthy
    |-- GET /api/ip_to_country/lookup?ip= Lookup país por IP (geo + round-trip)
    |-- GET /api/checkers                 Obtener checkers y latencias (round-trip)
    |-- POST /api/dns_resolver            Reenviar paquete DNS binario
    v
DNS API (Go / Gin) ──────────────────> Firebase Firestore
    ^                                        (dns_records,
    |                                         ip_health,
    |-- GET  /api/checkers                    health_checkers,
    |-- POST /api/ip_health                   ip_to_country)
    |-- POST /api/checkers
    |
Health Checker (C)                         (lee registros, reporta estado/latencias)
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
| Go | 1.22 | Lenguaje del DNS API |
| Gin | 1.9.1 | Framework HTTP para las rutas REST |
| C++ | 17 | Lenguaje del DNS Interceptor |
| C | 11 | Lenguaje del Health Checker |
| libcurl | 8.14 | Llamadas HTTP desde C++ y C al DNS API |
| GoogleTest | 1.14 | Framework de pruebas unitarias del Interceptor |
| Unity | 2.5.2 | Framework de pruebas unitarias del Health Checker |
| CMake | 3.16+ | Build system del Interceptor y del Health Checker |
| Firebase Firestore | REST API | Almacenamiento de registros DNS |
| Docker | 24+ | Contenedorización de todos los servicios |
| Kubernetes (kind) | 0.27 | Cluster local para desarrollo y entrega |
| Helm | 3+ | Orquestación y despliegue del sistema en K8s |
| Docker Compose | 2+ | Herramienta auxiliar para debug individual de componentes |

---

## 4. Estructura del código

### DNS API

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

### DNS Interceptor

```
dns-interceptor/
├── CMakeLists.txt            Build: dns_lib + dns_interceptor + tests con GoogleTest
├── Dockerfile                Build multi-etapa (alpine builder → alpine runtime)
└── src/
    ├── main.cpp              UDP socket, recvfrom loop, std::thread::detach por paquete
    ├── dns_packet.h          Constantes DNS, structs DNSQuestion/DNSRecord/WeightedIP/GeoEntry
    ├── dns_parser.h/cpp      Bytes UDP crudos → DNSQuestion (dominio, qtype, qclass)
    ├── dns_builder.h/cpp     Construye respuesta DNS A-record válida (RFC 1035)
    ├── api_client.h/cpp      HTTP hacia el DNS API con libcurl, Base64, JSON parsing manual
    │                         + get_checkers() y get_ip_latencies() para round-trip
    ├── record_selector.h/cpp Lógica de selección de IP por tipo de registro
    └── tests/
        ├── test_dns_parser.cpp    7 pruebas: extracción de dominio, qtype, qclass, buffer overrun
        ├── test_dns_builder.cpp   9 pruebas: QR=1, ANCOUNT=1, IP en RDATA, puntero comprimido
        └── test_record_selector.cpp  11 pruebas: single, multi, weight, geo, round-trip
```

**Decisiones de diseño del Interceptor:**

- Cada paquete UDP se maneja en un `std::thread::detach`. El loop principal vuelve a `recvfrom` inmediatamente sin esperar.
- `sendto` en UDP es thread-safe a nivel del kernel. No requiere mutex.
- Cada llamada HTTP crea su propio `CURL*` handle y lo destruye al terminar. Esto garantiza thread safety sin compartir estado.
- `curl_global_init` se llama una sola vez en `main()` antes de crear cualquier thread.
- El contador de round-robin es `std::atomic<uint64_t>` para evitar race conditions sin mutex.
- El generador aleatorio de `weight` y `geo` usa `thread_local std::mt19937` para que cada thread tenga su propio estado.
- Si `ip_is_healthy` no encuentra votos en Firebase (health checker aún no corrió), asume healthy y resuelve igual.
- El tipo `round-trip` consulta `GET /api/checkers` para encontrar el checker más cercano al cliente por país, luego usa `GET /api/ip_health` para obtener las latencias reales y selecciona la IP con menor latencia desde ese checker.

### Health Checker

```
health-checker/
├── CMakeLists.txt            Build: checker_lib + health_checker + tests con Unity
├── Dockerfile                Build multi-etapa (alpine builder → alpine runtime)
└── src/
    ├── main.c                Loop principal: registrar → leer registros → check → reportar → sleep
    ├── tcp_checker.h/c       Check TCP: POSIX socket no-bloqueante con select() para timeout
    ├── http_checker.h/c      Check HTTP: libcurl GET, verifica código esperado, soporte basic auth
    └── api_client.h/c        HTTP hacia el DNS API: api_get_targets(), api_post_ip_health(),
                              api_register_checker()
└── tests/
    ├── CMakeLists.txt        Unity descargado via CMake FetchContent
    ├── test_tcp_checker.c    3 pruebas: conexión a 8.8.8.8:53, puerto cerrado, latencia -1
    └── test_http_checker.c   3 pruebas: HTTP google.com, código incorrecto, host inalcanzable
```

**Variables de entorno del Health Checker:**

| Variable | Requerida | Descripción |
|---|---|---|
| `DNS_API_URL` | Sí | URL base del DNS API (ej: `http://dns-api:8080`) |
| `CHECKER_ID` | Sí | Identificador único de esta instancia |
| `CHECKER_COUNTRY` | Sí | Código de país ISO 3166-1 (ej: `CR`) |
| `CHECKER_CITY` | Sí | Ciudad (ej: `San Jose`) |
| `CHECKER_LAT` | No | Latitud geográfica (default: `0.0`) |
| `CHECKER_LON` | No | Longitud geográfica (default: `0.0`) |
| `HEALTH_CHECK_INTERVAL` | No | Segundos entre ciclos de check (default: `60`) |

### DNS UI

Aplicación web en React + Vite servida por nginx dentro del contenedor. nginx actúa como proxy inverso: las peticiones a `/api/*` se reenvían al DNS API interno del cluster, mientras que el resto sirve el bundle estático.

```
dns-ui/
├── Dockerfile                Build multi-etapa: Node (build Vite) → nginx (runtime)
├── nginx.conf                Proxy /api/* → http://dns-api:8080, fallback index.html
├── package.json
├── vite.config.js
└── src/
    ├── main.jsx              Entry point React
    ├── App.jsx               Navegación entre paneles (sidebar)
    ├── api/
    │   └── client.js         Wrapper fetch: get/post/put/del hacia /api/*
    ├── panels/
    │   ├── DNSRecordsPanel.jsx   CRUD de registros DNS (todos los tipos)
    │   ├── IPHealthPanel.jsx     Consulta de estado healthy/unhealthy por IP
    │   └── IPCountryPanel.jsx    CRUD de tabla IP-to-Country (CIDR → país)
    ├── forms/
    │   ├── DNSRecordForm.jsx     Formulario adaptativo según tipo de registro
    │   └── IPCountryForm.jsx     Formulario para entradas CIDR → país
    └── components/
        ├── Modal.jsx
        ├── RecordRow.jsx
        └── FormFields.jsx
```

**Paneles disponibles:**

| Panel | Funcionalidad |
|---|---|
| Registros DNS | Crear, editar y eliminar registros de cualquier tipo (`single`, `multi`, `weight`, `geo`, `round-trip`) con configuración de health check opcional |
| IP Health | Consultar el estado de salud de una IP (healthy/unhealthy) con latencia por checker |
| IP → País | CRUD de la tabla CIDR → país usada para resolución geográfica, con lookup rápido de IP a país |

Accesible en `http://localhost:30300` cuando el cluster está activo.

---

## 5. Instrucciones de ejecución

El sistema se despliega con Kubernetes usando kind y Helm. Esta es la forma oficial de entrega. Docker Compose solo se usa para debug puntual de un componente individual.

### Requisitos previos

- Docker 24+ instalado
- kind v0.27+ instalado (`curl -Lo ./kind https://kind.sigs.k8s.io/dl/v0.27.0/kind-linux-amd64 && chmod +x ./kind && sudo mv ./kind /usr/local/bin/kind`)
- kubectl instalado
- Helm 3+ instalado
- Acceso a internet (para conectar con Firebase)

### Paso 1: Clonar el repositorio

```bash
git clone git@github-marroquin:IsraelHerreraC/2026-01-IC7602.git
cd 2026-01-IC7602/P1
```

### Paso 2: Crear el cluster de Kubernetes

```bash
kind create cluster --name redes-p1 --config redes-p1/kind-cluster-demo.yaml
kubectl config use-context kind-redes-p1
```

El archivo `kind-cluster-demo.yaml` mapea tres puertos del host al cluster:

| Puerto host | NodePort | Protocolo | Servicio |
|---|---|---|---|
| 53 | 30053 | UDP | DNS Interceptor |
| 30080 | 30080 | TCP | DNS API |
| 30300 | 30300 | TCP | DNS UI |

### Paso 3: Construir las imágenes Docker

```bash
docker build -t dns-api:latest ./dns-api/
docker build -t dns-interceptor:latest ./dns-interceptor/
docker build -t health-checker:latest ./health-checker/
docker build -t dns-ui:latest ./dns-ui/
```

### Paso 4: Cargar las imágenes en el cluster

kind no tiene acceso al registry local de Docker; las imágenes deben cargarse explícitamente:

```bash
kind load docker-image dns-api:latest --name redes-p1
kind load docker-image dns-interceptor:latest --name redes-p1
kind load docker-image health-checker:latest --name redes-p1
kind load docker-image dns-ui:latest --name redes-p1
```

### Paso 5: Desplegar con Helm

```bash
helm install redes-p1 redes-p1/ --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8"
```

Helm crea el namespace `dns-p1`, despliega el DNS API en NodePort 30080, el DNS Interceptor en NodePort 30053 UDP y el Health Checker.

### Paso 6: Verificar que los pods están corriendo

```bash
kubectl get pods -n dns-p1
# Esperado (esperar ~20 segundos):
# dns-api-xxx           1/1 Running
# dns-interceptor-xxx   1/1 Running
# health-checker-xxx    1/1 Running
# dns-ui-xxx            1/1 Running

kubectl get svc -n dns-p1
# dns-api           NodePort   ...  8080:30080/TCP
# dns-interceptor   NodePort   ...    53:30053/UDP
# dns-ui            NodePort   ...  3000:30300/TCP
```

La DNS UI queda accesible en `http://localhost:30300`.

### Paso 7: Poblar Firebase y probar el sistema

```bash
# Cargar datos de prueba en Firebase
python3 firebase/seed.py

# Verificar el DNS API
curl http://localhost:30080/health
# {"status":"ok"}

# Probar resolución DNS local (interceptor en NodePort 30053)
nslookup -port=30053 single.test.local 127.0.0.1
# Address: 8.8.8.8

# Probar forward a 8.8.8.8
nslookup -port=30053 github.com 127.0.0.1
# Address: 140.82.114.3
```

### Destruir el cluster

```bash
kind delete cluster --name redes-p1
```

### Variables de entorno del sistema

| Variable | Componente | Valor en K8s |
|---|---|---|
| `FIREBASE_PROJECT_ID` | DNS API | `dns-p1-redes` |
| `FIREBASE_API_KEY` | DNS API | Ver credenciales del equipo |
| `UPSTREAM_DNS` | DNS API | `8.8.8.8` |
| `PORT` | DNS API | `8080` |
| `DNS_API_URL` | DNS Interceptor | `http://dns-api.dns-p1.svc.cluster.local:8080` |
| `INTERCEPTOR_PORT` | DNS Interceptor | `5353` (NodePort 30053 lo expone al exterior) |
| `DNS_API_URL` | Health Checker | `http://dns-api.dns-p1.svc.cluster.local:8080` |
| `CHECKER_ID` | Health Checker | `checker-k8s-1` |
| `CHECKER_COUNTRY` | Health Checker | `CR` |
| `CHECKER_CITY` | Health Checker | `San Jose` |
| `CHECKER_LAT` | Health Checker | `9.9281` |
| `CHECKER_LON` | Health Checker | `-84.0907` |
| `HEALTH_CHECK_INTERVAL` | Health Checker | `60` (segundos) |
| `REACT_APP_API_URL` | DNS UI | Configurado en nginx.conf — proxy a `http://dns-api.dns-p1.svc.cluster.local:8080` |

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
curl "http://localhost:30080/api/exists?domain=single.test.local"
# {"exists":true}
```

**Ejemplo — GET /api/record:**
```bash
curl "http://localhost:30080/api/record?domain=weight.test.local"
# {"type":"weight","weighted_ips":[{"ip":"10.0.0.1","weight":70},{"ip":"10.0.0.2","weight":30}]}
```

**Ejemplo — POST /api/dns_resolver:**
```bash
curl -X POST http://localhost:30080/api/dns_resolver \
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
| GET | `/api/checkers` | Lista todos los checkers registrados (usado por el Interceptor para round-trip) |

**Ejemplo — POST /api/ip_health:**
```bash
curl -X POST http://localhost:30080/api/ip_health \
  -H "Content-Type: application/json" \
  -d '{"ip":"10.0.0.1","checker_id":"checker-1","healthy":true,"latency_ms":12.5}'
# {"ok":true}
```

**Ejemplo — POST /api/checkers:**
```bash
curl -X POST http://localhost:30080/api/checkers \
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

Todos los tipos de registro aceptan el campo opcional `health_check`, que define cómo el Health Checker debe probar las IPs. Tiene dos variantes:

- **TCP:** `{"type":"tcp","interval_s":30,"timeout_ms":3000,"retries":3,"port":80}`
- **HTTP:** `{"type":"http","interval_s":30,"timeout_ms":3000,"retries":3,"path":"/health","expected_codes":[200,204]}`

**Ejemplo — POST /api/records (tipo geo con health check HTTP):**
```bash
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{
    "domain": "geo.test.local",
    "type": "geo",
    "geo_ips": [
      {"country": "CR", "ips": ["8.8.8.8"]},
      {"country": "US", "ips": ["1.1.1.1"]}
    ],
    "health_check": {"type":"tcp","interval_s":30,"timeout_ms":3000,"retries":3,"port":53}
  }'
# {"ok":true,"domain":"geo.test.local"}
```

**Ejemplo — POST /api/records (tipo single con health check TCP):**
```bash
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"srv.local","type":"single","ip":"8.8.8.8","health_check":{"type":"tcp","interval_s":30,"timeout_ms":3000,"retries":3,"port":53}}'
# {"ok":true,"domain":"srv.local"}
```

**Nota sobre CIDR en URLs:** Gin no acepta `/` en parámetros de ruta. Por eso los CIDRs usan `~` como separador en la URL. Por ejemplo, para el CIDR `10.0.0.0/8` la URL es `10.0.0.0~8`.

```bash
curl -X DELETE http://localhost:30080/api/ip_to_country/10.0.0.0~8
```

---

### Sistema

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Health check del contenedor |

---

## 8. Pruebas realizadas

El sistema cuenta con **56 pruebas** en total: 27 del DNS API (Go), 27 del DNS Interceptor (C++, incluyendo 11 de record selector) y 6 del Health Checker (C), más pruebas de integración end-to-end con tráfico DNS real.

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

---

### Pruebas del DNS Interceptor (C++ / GoogleTest)

El Interceptor tiene 27 pruebas unitarias: 7 del parser DNS, 9 del builder DNS y 11 del selector de IPs (record_selector).

#### Correr las pruebas del Interceptor

```bash
cd P1
docker build --target builder -t dns-interceptor:test ./dns-interceptor
docker run --rm dns-interceptor:test sh -c \
  "cmake --build build --target dns_tests -j\$(nproc) 2>/dev/null && ./build/tests/dns_tests"
```

**Salida esperada:**

```
[==========] Running 27 tests from 3 test suites.
[----------] 7 tests from DNSParser
[ RUN      ] DNSParser.ExtractsDomainSingleTestLocal       [OK]
[ RUN      ] DNSParser.ExtractsQTypeA                      [OK]
[ RUN      ] DNSParser.ExtractsQClassIN                    [OK]
[ RUN      ] DNSParser.RawEndPointsPastQuestionSection     [OK]
[ RUN      ] DNSParser.ExtractsDomainGeoTestLocal          [OK]
[ RUN      ] DNSParser.ReturnsEmptyDomainOnTruncatedBuffer [OK]
[ RUN      ] DNSParser.ReturnsEmptyDomainOnNullBuffer      [OK]
[----------] 9 tests from DNSBuilderTest
[ RUN      ] DNSBuilderTest.ResponseIsNotEmpty             [OK]
[ RUN      ] DNSBuilderTest.PreservesQueryID               [OK]
[ RUN      ] DNSBuilderTest.QRBitIsSetToResponse           [OK]
[ RUN      ] DNSBuilderTest.OpcodeIsStillZero              [OK]
[ RUN      ] DNSBuilderTest.RABitIsSet                     [OK]
[ RUN      ] DNSBuilderTest.ANCountIsOne                   [OK]
[ RUN      ] DNSBuilderTest.RDATAContainsCorrectIP         [OK]
[ RUN      ] DNSBuilderTest.AnswerPointerIsCompressed      [OK]
[ RUN      ] DNSBuilderTest.RDLengthIsFour                 [OK]
[----------] 11 tests from RecordSelector
[ RUN      ] RecordSelector.SingleReturnsIp                [OK]
[ RUN      ] RecordSelector.SingleReturnsEmptyWhenNoIp     [OK]
[ RUN      ] RecordSelector.MultiRoundRobin                [OK]
[ RUN      ] RecordSelector.MultiReturnsEmptyOnEmptyList   [OK]
[ RUN      ] RecordSelector.WeightAlwaysReturnsOne         [OK]
[ RUN      ] RecordSelector.WeightRespectsDistribution     [OK]
[ RUN      ] RecordSelector.GeoMatchesCountry              [OK]
[ RUN      ] RecordSelector.GeoFallsBackToDefault          [OK]
[ RUN      ] RecordSelector.GeoFallsBackToAnyIpWhenNoMatch [OK]
[ RUN      ] RecordSelector.RoundTripFallsBackToFirstIpWithoutApi [OK]
[ RUN      ] RecordSelector.RoundTripReturnsEmptyOnEmptyList [OK]
[  PASSED  ] 27 tests.
```

#### Detalle de pruebas del parser (DNSParser)

| Prueba | Qué verifica |
|---|---|
| `ExtractsDomainSingleTestLocal` | Parser extrae `single.test.local` de bytes hardcodeados |
| `ExtractsQTypeA` | Campo `qtype` es 1 (A record) |
| `ExtractsQClassIN` | Campo `qclass` es 1 (IN) |
| `RawEndPointsPastQuestionSection` | `raw_end` apunta al byte 35, justo después de la question section |
| `ExtractsDomainGeoTestLocal` | Funciona con labels de diferente longitud |
| `ReturnsEmptyDomainOnTruncatedBuffer` | Buffer de 4 bytes retorna `{}` sin crash |
| `ReturnsEmptyDomainOnNullBuffer` | Puntero nulo retorna `{}` sin crash |

#### Detalle de pruebas del builder (DNSBuilderTest)

| Prueba | Qué verifica |
|---|---|
| `ResponseIsNotEmpty` | La respuesta tiene bytes |
| `PreservesQueryID` | Bytes [0-1] son `0xAB 0xCD` del query original |
| `QRBitIsSetToResponse` | Bit 7 del byte 2 es 1 (QR=response) |
| `OpcodeIsStillZero` | Bits 3-6 del byte 2 son 0 (OPCODE=QUERY) |
| `RABitIsSet` | Bit 7 del byte 3 es 1 (RA=available) |
| `ANCountIsOne` | Bytes [6-7] valen 1 en big-endian |
| `AnswerPointerIsCompressed` | Primeros 2 bytes del Answer RR son `0xC0 0x0C` |
| `RDLengthIsFour` | Campo RDLENGTH es 4 bytes (IPv4) |
| `RDATAContainsCorrectIP` | Bytes finales son `10, 0, 0, 1` |

#### Detalle de pruebas del selector (RecordSelector)

| Prueba | Qué verifica |
|---|---|
| `SingleReturnsIp` | Tipo `single` retorna la IP configurada |
| `SingleReturnsEmptyWhenNoIp` | IP vacía en `single` → retorna `""` |
| `MultiRoundRobin` | 9 llamadas distribuyen equitativamente entre 3 IPs (3 cada una) |
| `MultiReturnsEmptyOnEmptyList` | Lista vacía → retorna `""` |
| `WeightAlwaysReturnsOne` | Con una sola IP al 100%, siempre la retorna |
| `WeightRespectsDistribution` | 1000 llamadas: IP con peso 90 aparece >750 veces |
| `GeoMatchesCountry` | Registro con entradas CR/US → cliente CR recibe IP de CR |
| `GeoFallsBackToDefault` | Si no hay match de país pero hay `default`, retorna la IP default |
| `GeoFallsBackToAnyIpWhenNoMatch` | Sin default ni match → retorna la primera IP disponible |
| `RoundTripFallsBackToFirstIpWithoutApi` | Sin APIClient (nullptr) → retorna la primera IP |
| `RoundTripReturnsEmptyOnEmptyList` | Lista vacía sin API → retorna `""` |

---

### Pruebas del Health Checker (C / Unity)

El Health Checker tiene 6 pruebas unitarias que verifican el comportamiento de los checkers TCP y HTTP.

#### Correr las pruebas del Health Checker

```bash
cd P1
docker build --target builder -t health-checker:test ./health-checker
docker run --rm health-checker:test sh -c \
  "cmake --build build --target checker_tests -j\$(nproc) 2>/dev/null && ./build/tests/checker_tests"
```

**Salida esperada:**

```
Unity test run 1 of 1
...test_tcp_connects_to_google_dns
test_tcp_fails_on_closed_port
test_tcp_reports_negative_latency_on_failure
test_http_succeeds_for_google
test_http_fails_for_wrong_expected_code
test_http_fails_on_unreachable_host

-----------------------
6 Tests 0 Failures 0 Ignored
OK
```

#### Detalle de pruebas TCP (test_tcp_checker.c)

| Prueba | Qué verifica |
|---|---|
| `test_tcp_connects_to_google_dns` | Conexión TCP a `8.8.8.8:53` retorna `reachable=true` y `latency_ms >= 0` |
| `test_tcp_fails_on_closed_port` | Conexión a `127.0.0.1:19999` (puerto cerrado) retorna `reachable=false` |
| `test_tcp_reports_negative_latency_on_failure` | Cuando la conexión falla, `latency_ms` es -1 |

#### Detalle de pruebas HTTP (test_http_checker.c)

| Prueba | Qué verifica |
|---|---|
| `test_http_succeeds_for_google` | GET a `http://google.com/` con códigos esperados `{200, 301, 302}` → `reachable=true` |
| `test_http_fails_for_wrong_expected_code` | Mismo host pero código esperado `{999}` → `reachable=false` |
| `test_http_fails_on_unreachable_host` | GET a `http://192.0.2.1/` (host no enrutable) → `reachable=false`, `latency_ms=-1` |

---

### Pruebas de integración end-to-end

Estas pruebas verifican el pipeline completo con tráfico DNS real.

#### Requisito previo

El cluster de kind debe estar corriendo con ambos pods en estado `1/1 Running` (ver sección 5). El interceptor está expuesto en el puerto 30053 UDP del host.

#### Todos los tipos de registro

```bash
# single — siempre la misma IP
nslookup single.test.local 127.0.0.1
# Esperado: Address: 8.8.8.8

# multi — round-robin cíclico
nslookup multi.test.local 127.0.0.1   # 8.8.8.8
nslookup multi.test.local 127.0.0.1   # 1.1.1.1
nslookup multi.test.local 127.0.0.1   # 8.8.4.4

# weight — distribución probabilística 70/30
nslookup weight.test.local 127.0.0.1
# Esperado: 8.8.8.8 (~70% de las veces) o 1.1.1.1 (~30%)

# geo — IP del país del cliente (10.244.x.x mapeado a CR)
nslookup geo.test.local 127.0.0.1
# Esperado: 8.8.8.8 (CR)

# round-trip — IP con menor latencia medida por el Health Checker
nslookup roundtrip.test.local 127.0.0.1
# Esperado: 8.8.8.8 (latencia ~66ms vs 1.1.1.1 ~72ms)

# dominio externo — forward a 8.8.8.8
nslookup -port=30053 github.com 127.0.0.1
# Esperado: IP real de GitHub
```

#### Prueba de concurrencia

```bash
for i in $(seq 1 20); do nslookup -port=30053 multi.test.local 127.0.0.1 & done; wait
```

Verifica que el interceptor maneja 20 queries en paralelo sin race conditions. Las IPs deben estar distribuidas equitativamente entre `10.0.0.2`, `10.0.0.3` y `10.0.0.4`.

#### Verificar los logs del interceptor

```bash
kubectl logs -n dns-p1 -l app=dns-interceptor -f
```

Formato de logs esperado:

```
[query] 10.244.0.1 dominio=single.test.local
[local] single.test.local → 10.0.0.1 (tipo=single)
[query] 10.244.0.1 dominio=geo.test.local
[geo]   cliente 10.244.0.1 → país=CR
[local] geo.test.local → 10.0.1.1 (tipo=geo)
[query] 10.244.0.1 dominio=github.com
[fwd]   github.com → 8.8.8.8
```

---

### Prueba manual con curl — flujo completo

Esta prueba verifica el flujo completo de creación, consulta y eliminación de un registro DNS via los endpoints HTTP.

```bash
# 1. Crear registro
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"prueba.manual.local","type":"single","ip":"10.50.0.1"}'
# Esperado: {"ok":true,"domain":"prueba.manual.local"}

# 2. Verificar que existe
curl "http://localhost:30080/api/exists?domain=prueba.manual.local"
# Esperado: {"exists":true}

# 3. Obtener el registro
curl "http://localhost:30080/api/record?domain=prueba.manual.local"
# Esperado: {"type":"single","ip":"10.50.0.1",...}

# 4. Eliminar
curl -X DELETE http://localhost:30080/api/records/prueba.manual.local
# Esperado: {"ok":true}

# 5. Verificar que ya no existe
curl "http://localhost:30080/api/exists?domain=prueba.manual.local"
# Esperado: {"exists":false}
```

---

## 9. Recomendaciones

1. **Usar `nslookup` o `dig` para probar el sistema completo.** Una vez que el DNS Interceptor esté corriendo en puerto 53, `nslookup single.test.local <IP-del-contenedor>` es la prueba más directa de que todo el pipeline funciona.

2. **Levantar el DNS API primero antes que el Interceptor.** El Interceptor depende del API en su startup. Docker Compose usa `depends_on`, pero el healthcheck del API (`GET /health`) debe responder antes de que el Interceptor empiece a recibir queries.

3. **No usar el puerto 53 en Linux sin deshabilitar `systemd-resolved` primero.** En Ubuntu/Debian, el servicio `systemd-resolved` ocupa el puerto 53 por defecto. Para liberarlo: `sudo systemctl disable systemd-resolved && sudo systemctl stop systemd-resolved`. Esto es necesario para correr el Interceptor localmente fuera de Docker.

4. **Poblar la colección `ip_to_country` antes de probar el tipo `geo`.** Sin esos datos el lookup retorna país vacío y el Interceptor no puede hacer geo-routing. Usar el script `firebase/seed.py` o los endpoints POST del API.

5. **Las IPs en los registros `round-trip` deben tener votos en `ip_health` para que el Health Checker tenga información de latencia.** Si el Health Checker no ha corrido todavía, el Interceptor no tendrá latencias reales con qué comparar.

6. **Usar `kubectl logs -n dns-p1 -l app=dns-api -f` para ver los logs del API en tiempo real.** Cada request queda registrado con método, ruta y código de respuesta, lo cual facilita mucho el debug de integración.

7. **El cliente Firebase tiene timeout de 5 segundos en cada request.** Si Firebase no responde en ese tiempo, el request al DNS API falla con 500 o 502. Verificar la conexión a internet y las credenciales si los logs muestran timeouts frecuentes.

8. **No mezclar el puerto 8080 con otros servicios en desarrollo local.** Si otro servicio ya usa el 8080, cambiar `DNS_API_PORT` en el `.env` antes de levantar.

9. **Para pruebas de rendimiento, Gin maneja concurrencia automáticamente** via goroutines — una por request. No es necesario implementar ningún pool de threads. Sin embargo, el cuello de botella real son las llamadas a Firebase, que tienen latencia de red.

10. **Mantener el archivo `.env` fuera del repositorio.** Las credenciales de Firebase no deben commitearse. Verificar que `.env` está en `.gitignore` antes de hacer push.

11. **Para agregar un nuevo tipo de registro DNS:** solo se necesita modificar `firebase/client.go` en la función `parseFirestoreDoc` para parsear los nuevos campos, y `dnsRecordToFirestore` para serializarlos. Los handlers no necesitan cambios.

12. **El flag `*bool` en el campo `Healthy` del POST /api/ip_health es intencional.** Si se usara `bool`, Gin no podría distinguir entre un campo ausente y un campo con valor `false`. El puntero permite que `binding:"required"` funcione correctamente.

13. **El Interceptor requiere `libstdc++` en la imagen runtime de Docker.** Alpine no lo incluye por defecto. Omitirlo causa errores de "symbol not found" al iniciar el contenedor a pesar de que la compilación haya sido exitosa.

14. **Deshabilitar `systemd-resolved` antes de correr el Interceptor fuera de Docker en Linux.** En Ubuntu/Debian, este servicio ocupa el puerto 53 por defecto: `sudo systemctl disable systemd-resolved && sudo systemctl stop systemd-resolved`.

15. **El tipo `geo` requiere datos en la colección `ip_to_country` para funcionar.** Sin CIDRs registrados, el lookup retorna país vacío y el Interceptor hace forward. Usar el script `firebase/seed.py` para cargar datos iniciales.

16. **`stdout` en el contenedor Docker debe estar sin buffering para ver los logs en tiempo real.** El Interceptor llama `setvbuf(stdout, nullptr, _IONBF, 0)` al inicio exactamente por esto.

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

13. **C++ con sockets POSIX permite implementar el servidor UDP con control total sobre el protocolo.** No hay capas de abstracción entre el binario DNS y el socket, lo que facilita verificar la corrección de los paquetes a nivel de bytes.

14. **El parsing manual de JSON en el Interceptor evita dependencias externas.** Como el formato de respuesta del DNS API es predecible (`{"type":"...","ip":"...","ips":[...]}`), se puede extraer la información con búsquedas de string sin necesidad de una librería JSON. Esto mantiene el build simple y el binario pequeño.

15. **Las pruebas unitarias del Interceptor usan bytes hardcodeados de paquetes DNS reales.** Esto garantiza que el parser funciona contra el formato exacto que `nslookup` y `dig` generan, no contra una representación simplificada. El builder se verifica con un decodificador Python independiente que confirma la validez RFC 1035 de los bytes generados.

16. **La separación entre `dns_lib` (librería) y `dns_interceptor` (binario) en CMake permite que los tests linkeen directamente contra el código sin recompilar.** GoogleTest se descarga automáticamente con `FetchContent` en el build de Docker, sin requerir instalación previa en el sistema.

17. **El Health Checker habla con el DNS API, no con Firebase directamente.** Aunque el enunciado describe que el HC lee de Firebase, la arquitectura real del proyecto usa el DNS API como capa de abstracción. Esto evita duplicar la serialización de Firestore en C y mantiene Firebase oculto detrás del API.

18. **C con sockets POSIX no-bloqueantes (`O_NONBLOCK` + `select()`) es la técnica correcta para implementar timeouts en conexiones TCP.** La alternativa (`SO_RCVTIMEO` / `SO_SNDTIMEO`) tiene comportamiento diferente entre sistemas operativos. `select()` es POSIX estándar y comportamiento predecible.

19. **Unity via CMake FetchContent evita incluir el framework en el repositorio.** Unity v2.5.2 se descarga durante el build del contenedor Docker, manteniendo el repo limpio sin sacrificar reproducibilidad.

---

## 11. Health Checker (C)

### Descripción

El Health Checker es un daemon escrito en GNU C11 que realiza monitoreo periódico de las IPs registradas en el sistema DNS. Su ciclo de operación es:

1. Al arrancar, leer variables de entorno y registrarse en el DNS API con su ubicación geográfica (`POST /api/checkers`).
2. En loop infinito:
   a. Obtener todos los registros DNS via `GET /api/records`.
   b. Extraer las IPs únicas con su configuración de health check (`health_check.type`, `health_check.timeout`, `health_check.retries`, etc.).
   c. Para cada IP, ejecutar el check correspondiente (TCP o HTTP) con el número de reintentos configurado.
   d. Reportar el resultado + latencia medida via `POST /api/ip_health`.
   e. Dormir `HEALTH_CHECK_INTERVAL` segundos.

### Arquitectura interna

```
main.c
  ├── api_client.c   GET /api/records, POST /api/ip_health, POST /api/checkers
  ├── tcp_checker.c  POSIX socket no-bloqueante + select() para timeout
  └── http_checker.c libcurl GET con verificación de código y soporte basic auth
```

### Tipos de health check soportados

**TCP:**
```json
{
  "type": "tcp",
  "interval_s": 30,
  "timeout_ms": 3000,
  "retries": 3,
  "port": 53
}
```
Abre una conexión TCP al host:puerto con timeout. Si `port` no está especificado, usa 80.

**HTTP:**
```json
{
  "type": "http",
  "interval_s": 30,
  "timeout_ms": 3000,
  "retries": 3,
  "path": "/health",
  "expected_codes": [200, 204],
  "basic_auth": {"username": "user", "password": "pass"}
}
```
Realiza un GET HTTP al host con el path configurado. Verifica que el código de respuesta esté en `expected_codes`. Soporte opcional de autenticación básica via `CURLOPT_USERPWD`.

### Protocolo con el DNS API

El HC usa el siguiente contrato:

**Registrarse al inicio:**
```bash
POST /api/checkers
{"checker_id":"checker-k8s-1","lat":9.9281,"lon":-84.0907,"country":"CR","city":"San Jose"}
# → {"ok":true}
```

**Obtener IPs a chequear:**
```bash
GET /api/records
# → {"records":[{"domain":"srv.local","type":"single","ip":"10.1.0.1","health_check":{"type":"tcp",...}},...]}
```

**Reportar resultado:**
```bash
POST /api/ip_health
{"ip":"10.1.0.1","checker_id":"checker-k8s-1","healthy":true,"latency_ms":12.5}
# → {"ok":true}
```

### Votación de mayoría

El DNS API implementa votación de mayoría simple para determinar si una IP está healthy:

- Cada instancia del HC vota de forma independiente.
- Los votos se almacenan en `ip_health/{ip}.votes = {"checker-1": true, "checker-2": false, ...}`.
- La mayoría determina el campo `healthy`: si más de la mitad votan `true`, la IP se considera healthy.
- El Interceptor consulta este campo antes de responder una query DNS.

Si el HC aún no ha corrido (no hay votos), el Interceptor asume que la IP está healthy (fail-open).

### Despliegue en Kubernetes

El Health Checker se despliega como un `Deployment` con `replicaCount: 1` en el namespace `dns-p1`. La imagen se construye con Docker multi-stage para mantener el tamaño pequeño:

```bash
# Construir
docker build -t health-checker:latest ./health-checker

# Cargar en kind
kind load docker-image health-checker:latest --name redes-p1

# Verificar
kubectl get pods -n dns-p1 -l app=health-checker
kubectl logs -n dns-p1 -l app=health-checker -f
```

**Logs esperados al inicio:**
```
[HC] registrando checker-k8s-1 en http://dns-api.dns-p1.svc.cluster.local:8080
[HC] checker registrado OK
[HC] ciclo: obteniendo registros...
[HC] 5 registros, 7 IPs únicas
[HC] check TCP 10.0.0.1:80 → healthy=1 latencia=4ms
[HC] check HTTP http://10.0.0.2/health → healthy=1 latencia=12ms
[HC] resultados reportados. durmiendo 60s...
```

### Pruebas

Ver la sección [Pruebas del Health Checker (C / Unity)](#pruebas-del-health-checker-c--unity) en §8.
