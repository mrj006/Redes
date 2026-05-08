# Proyecto 1 — DNS System: DNS API, DNS Interceptor y Health Checker

**Tecnológico de Costa Rica — Redes (IC7602)**
**Primer Semestre 2026**
**Integrantes:**
- Raúl Sanabria Marroquín — 2020182835
- Israel Herrera Campos — 2017080060
- Kendall Piedra Navarro — 2023164712
- Jose Sequeira Chacon — 2019380131

---

## Tabla de contenidos

1. [Arquitectura](#1-arquitectura)
2. [Tecnologías utilizadas](#2-tecnologías-utilizadas)
3. [Componentes del sistema](#3-componentes-del-sistema)
   - [3.1 DNS API (Go)](#31-dns-api-go)
   - [3.2 DNS Interceptor (C++)](#32-dns-interceptor-c)
   - [3.3 Health Checker (C)](#33-health-checker-c)
   - [3.4 DNS UI (React)](#34-dns-ui-react)
4. [Instrucciones de ejecución](#4-instrucciones-de-ejecución)
5. [Variables de entorno](#5-variables-de-entorno)
6. [Endpoints disponibles](#6-endpoints-disponibles)
7. [Pruebas realizadas](#7-pruebas-realizadas)
8. [Recomendaciones](#8-recomendaciones)
9. [Conclusiones](#9-conclusiones)

---

## 1. Arquitectura

```mermaid
graph TD
    Client["DNS Client\nnslookup / OS"]
    Interceptor["DNS Interceptor\nC++ · UDP/5353"]
    API["DNS API\nGo · HTTP/8080"]
    Firebase["Firebase Firestore\ndns_records · ip_health\nhealth_checkers · ip_to_country"]
    PublicDNS["Public DNS\n8.8.8.8 · UDP/53"]
    HC["Health Checker\nC · daemon"]
    UI["DNS UI\nReact · NodePort 30300"]

    Client -->|"UDP query"| Interceptor
    Interceptor -->|"GET /api/exists\nGET /api/record\nGET /api/ip_health\nGET /api/checkers\nPOST /api/dns_resolver"| API
    API -->|"REST"| Firebase
    Firebase -->|"documentos"| API
    API -->|"UDP"| PublicDNS
    HC -->|"GET /api/records\nPOST /api/ip_health\nPOST /api/checkers"| API
    UI -->|"GET/POST/PUT/DELETE\n/api/records\n/api/ip_to_country"| API
```

**Flujo de una consulta estándar:**

```mermaid
sequenceDiagram
    participant I as DNS Interceptor
    participant A as DNS API
    participant F as Firebase
    participant P as 8.8.8.8

    I->>A: GET /api/exists?domain=foo
    A->>F: GET dns_records/foo
    F-->>A: 200 / 404
    A-->>I: {"exists": true}

    I->>A: GET /api/record?domain=foo
    A->>F: GET dns_records/foo
    F-->>A: documento completo
    A-->>I: {"type":"single","ip":"..."}

    I->>A: GET /api/ip_health?ip=10.0.0.1
    A->>F: GET ip_health/10.0.0.1
    F-->>A: {"healthy": true}
    A-->>I: {"healthy": true}

    note over I: IP unhealthy o dominio inexistente

    I->>A: POST /api/dns_resolver {"data":"BASE64"}
    A->>P: UDP query (bytes crudos)
    P-->>A: UDP response
    A-->>I: {"data":"BASE64"}
```

---

## 2. Tecnologías utilizadas

| Tecnología | Versión | Uso |
|---|---|---|
| Go | 1.22 | Lenguaje del DNS API |
| Gin | 1.9.1 | Framework HTTP para las rutas REST |
| C++ | 17 | Lenguaje del DNS Interceptor |
| C | 11 | Lenguaje del Health Checker |
| React + Vite | 18 / 5 | Lenguaje del DNS UI |
| libcurl | 8.14 | Llamadas HTTP desde C++ y C al DNS API |
| GoogleTest | 1.14 | Framework de pruebas unitarias del Interceptor |
| Unity | 2.5.2 | Framework de pruebas unitarias del Health Checker |
| Vitest | 1.6 | Framework de pruebas unitarias del DNS UI |
| Testing Library | 16 | Utilidades de renderizado y consulta DOM para tests React |
| CMake | 3.16+ | Build system del Interceptor y del Health Checker |
| Firebase Firestore | REST API | Almacenamiento de registros DNS |
| Docker | 24+ | Contenedorización de todos los servicios |
| Kubernetes (kind) | 0.27 | Cluster local para desarrollo y entrega |
| Helm | 3+ | Orquestación y despliegue del sistema en K8s |
| Docker Compose | 2+ | Herramienta auxiliar para debug individual de componentes |

---

## 3. Componentes del sistema

### 3.1 DNS API (Go)

API REST que actúa como intermediario entre el DNS Interceptor y el resto del sistema. Sus responsabilidades son:

- Consultar Firebase Firestore para determinar si un dominio tiene registro propio.
- Reenviar paquetes DNS binarios a un servidor DNS externo (por defecto 8.8.8.8) cuando no existe registro local.
- Exponer endpoints de lectura para el DNS Interceptor y de escritura para el Health Checker y la DNS UI.

El DNS API no implementa lógica de resolución por tipo de registro. Esa responsabilidad pertenece al DNS Interceptor.

#### Arquitectura interna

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
│   ├── checkers.go           GET y POST /api/checkers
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

#### Decisiones de diseño

- **Cada handler vive en su propio archivo.** Esto mantiene la responsabilidad única y facilita encontrar el código de cada endpoint.
- **El cliente Firebase (`client.go`) encapsula toda la lógica de serialización del formato propietario de Firestore.** Los handlers no saben que los datos vienen de Firestore. Cada operación tiene timeout HTTP de 5 segundos.
- **El módulo `udp/forwarder.go` no interpreta paquetes DNS.** Solo transporta bytes. Esto mantiene la separación entre transporte y protocolo.
- **Base64 para paquetes DNS:** los paquetes DNS son binarios puros. Codificarlos en Base64 permite transportarlos sobre HTTP/JSON sin un protocolo binario personalizado.
- **Ningún valor está quemado en el código.** Toda configuración se inyecta via variables de entorno.
- **El flag `*bool` en el campo `Healthy` del POST /api/ip_health es intencional.** El puntero permite que `binding:"required"` distinga entre un campo ausente y un campo con valor `false`.

---

### 3.2 DNS Interceptor (C++)

Servidor UDP en C++ que escucha en el puerto 5353 internamente (expuesto como NodePort 30053 en Kubernetes) e intercepta todas las consultas DNS antes de que lleguen a un resolver externo. Su lógica de decisión por paquete es:

1. Si el paquete es un query estándar (QR=0, OPCODE=0): extraer el dominio.
2. Consultar al DNS API si el dominio existe en Firebase.
3. Si existe: obtener el registro, seleccionar una IP según el tipo (`single`, `multi`, `weight`, `geo`, `round-trip`) y verificar que esté healthy.
4. Si no existe o la IP está unhealthy: codificar el paquete en Base64 y enviarlo al DNS API para reenvío a 8.8.8.8.
5. Devolver la respuesta DNS al cliente original.

Cada paquete UDP se maneja en un thread separado (`std::thread::detach`) para atender múltiples clientes concurrentemente.

El tipo `round-trip` usa latencias reales: el Interceptor consulta los checkers registrados (`GET /api/checkers`), encuentra el más cercano al cliente por coincidencia de país, y selecciona la IP con menor latencia medida por ese checker (`GET /api/ip_health?ip=X`).

#### Arquitectura interna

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

#### Decisiones de diseño

- **Cada paquete UDP se maneja en un `std::thread::detach`.** El loop principal vuelve a `recvfrom` inmediatamente sin esperar.
- **`sendto` en UDP es thread-safe a nivel del kernel.** No requiere mutex.
- **Cada llamada HTTP crea su propio `CURL*` handle** y lo destruye al terminar. Garantiza thread safety sin compartir estado.
- **`curl_global_init` se llama una sola vez en `main()`** antes de crear cualquier thread.
- **El contador de round-robin es `std::atomic<uint64_t>`** para evitar race conditions sin mutex.
- **El generador aleatorio de `weight` y `geo` usa `thread_local std::mt19937`** para que cada thread tenga su propio estado.
- **Si `ip_is_healthy` no encuentra votos en Firebase** (health checker aún no corrió), asume healthy (fail-open).
- **`stdout` sin buffering** (`setvbuf(stdout, nullptr, _IONBF, 0)`) para ver logs en tiempo real dentro del contenedor.

---

### 3.3 Health Checker (C)

Daemon en GNU C11 que realiza monitoreo periódico de las IPs registradas en el sistema DNS. Sus responsabilidades son:

- Registrarse al inicio con su ubicación geográfica via `POST /api/checkers`.
- Obtener todos los registros DNS via `GET /api/records` y extraer las IPs con su configuración de health check.
- Realizar health checks **TCP** (conexión POSIX no-bloqueante con `select()` para timeout, soporte de retries).
- Realizar health checks **HTTP** (GET con libcurl, verificación de código esperado, soporte de basic auth y path configurable).
- Medir la latencia de cada check y reportarla junto con el estado healthy/unhealthy via `POST /api/ip_health`.
- Correr en loop con intervalo configurable via `HEALTH_CHECK_INTERVAL`.

El Health Checker alimenta el sistema de votación de mayoría simple del DNS API: múltiples instancias en distintas regiones geográficas votan sobre el estado de cada IP. Los votos se almacenan en `ip_health/{ip}.votes = {"checker-1": true, "checker-2": false, ...}`. Si más de la mitad votan `true`, la IP se considera healthy.

#### Arquitectura interna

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

#### Tipos de health check soportados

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
Realiza un GET HTTP al host con el path configurado. Verifica que el código de respuesta esté en `expected_codes`. Soporta autenticación básica via `CURLOPT_USERPWD`.

#### Protocolo con el DNS API

**Registrarse al inicio:**
```bash
POST /api/checkers
{"checker_id":"checker-k8s-1","lat":9.9281,"lon":-84.0907,"country":"CR","city":"San Jose"}
# → {"ok":true}
```

**Obtener IPs a chequear:**
```bash
GET /api/records
# → {"records":[{"domain":"srv.local","type":"single","ip":"...","health_check":{"type":"tcp",...}},...]}
```

**Reportar resultado:**
```bash
POST /api/ip_health
{"ip":"10.1.0.1","checker_id":"checker-k8s-1","healthy":true,"latency_ms":12.5}
# → {"ok":true}
```

#### Decisiones de diseño

- **C con sockets POSIX no-bloqueantes** (`O_NONBLOCK` + `select()`) para timeouts TCP. `SO_RCVTIMEO` / `SO_SNDTIMEO` tienen comportamiento distinto entre sistemas operativos; `select()` es POSIX estándar.
- **Unity via CMake FetchContent** evita incluir el framework en el repositorio. Se descarga durante el build del contenedor.
- **El HC habla con el DNS API, no con Firebase directamente.** Esto evita duplicar la serialización de Firestore en C y mantiene Firebase oculto detrás del API.

---

### 3.4 DNS UI (React)

Aplicación web en React + Vite servida por nginx dentro del contenedor. nginx actúa como proxy inverso: las peticiones a `/api/*` se reenvían al DNS API interno del cluster, mientras que el resto sirve el bundle estático.

#### Arquitectura interna

```
dns-ui/
├── Dockerfile                Build multi-etapa: Node (tests + build Vite) → nginx (runtime)
├── package.json
├── vite.config.js            Configura Vite y Vitest (jsdom, setupFiles)
└── src/
    ├── main.jsx              Entry point React
    ├── App.jsx               Navegación entre paneles (sidebar)
    ├── api/
    │   └── client.js         Wrapper fetch: get/post/put/del hacia /api/*
    ├── components/
    │   ├── FormFields.jsx     Campos de formulario reutilizables
    │   ├── Icon.jsx           Componente de iconos
    │   ├── Modal.jsx          Ventana modal genérica
    │   ├── Notification.jsx   Notificaciones de éxito/error
    │   ├── RecordRow.jsx      Fila de tabla para un registro DNS
    │   └── TypeBadge.jsx      Badge de color según tipo de registro
    ├── forms/
    │   └── DNSRecordForm.jsx  Formulario adaptativo según tipo de registro
    ├── panels/
    │   ├── DNSRecordsPanel.jsx   CRUD de registros DNS (todos los tipos)
    │   ├── IPHealthPanel.jsx     Consulta de estado healthy/unhealthy por IP
    │   └── IPToCountryPanel.jsx  CRUD de la tabla CIDR → país
    └── tests/
        ├── setup.js              Configura jest-dom matchers globales
        ├── api.test.js           4 pruebas: GET, POST, PUT, DELETE del cliente HTTP
        ├── FormFields.test.jsx   7 pruebas: Field, Btn, Select
        └── DNSRecordForm.test.jsx  9 pruebas: cambio de tipo, health check, payload onSave
```

#### Paneles disponibles

| Panel | Funcionalidad |
|---|---|
| Registros DNS | Crear, editar y eliminar registros de cualquier tipo (`single`, `multi`, `weight`, `geo`, `round-trip`) con configuración de health check opcional |
| IP Health | Consultar el estado de salud de una IP (healthy/unhealthy) con latencia y votos por checker |
| IP → País | CRUD de la tabla CIDR → país usada para resolución geográfica, con lookup rápido de IP a país |

Accesible en `http://localhost:30300` cuando el cluster está activo.

---

## 4. Instrucciones de ejecución

El sistema se despliega con Kubernetes usando kind y Helm. Esta es la forma oficial de entrega. Docker Compose solo se usa para debug puntual de un componente individual.

### Requisitos previos

- Docker 24+ instalado
- kind v0.27+ instalado (`curl -Lo ./kind https://kind.sigs.k8s.io/dl/v0.27.0/kind-linux-amd64 && chmod +x ./kind && sudo mv ./kind /usr/local/bin/kind`)
- kubectl instalado
- Helm 3+ instalado
- Python 3 instalado (para el script de seed)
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

### Paso 5: Poblar Firebase con datos de prueba

```bash
python3 firebase/seed.py
```

Esto carga los registros: `single.test.local`, `multi.test.local`, `geo.test.local`, `weight.test.local`, `round-trip.test.local` y las entradas de IP-to-Country.

### Paso 6: Desplegar con Helm

```bash
helm install redes-p1 redes-p1/ \
  --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" \
  --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8"
```

Helm crea el namespace `dns-p1` y despliega los cuatro servicios: DNS API (NodePort 30080), DNS Interceptor (NodePort 30053 UDP), Health Checker y DNS UI (NodePort 30300).

### Paso 7: Verificar que los pods están corriendo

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

### Paso 8: Probar el sistema

```bash
# Verificar el DNS API
curl http://localhost:30080/health
# {"status":"ok"}

# Probar resolución DNS local (interceptor en NodePort 30053)
nslookup -port=30053 single.test.local 127.0.0.1
# Address: 8.8.8.8

# Probar forward a 8.8.8.8
nslookup -port=30053 github.com 127.0.0.1
# Address: IP real de GitHub
```

### Destruir el cluster

```bash
kind delete cluster --name redes-p1
```

---

## 5. Variables de entorno

| Variable | Componente | Requerida | Valor en K8s / Default |
|---|---|---|---|
| `FIREBASE_PROJECT_ID` | DNS API | Sí | `dns-p1-redes` |
| `FIREBASE_API_KEY` | DNS API | Sí | Ver credenciales del equipo |
| `UPSTREAM_DNS` | DNS API | No | `8.8.8.8` |
| `PORT` | DNS API | No | `8080` |
| `DNS_API_URL` | DNS Interceptor | Sí | `http://dns-api.dns-p1.svc.cluster.local:8080` |
| `INTERCEPTOR_PORT` | DNS Interceptor | No | `5353` (NodePort 30053 lo expone al exterior) |
| `DNS_API_URL` | Health Checker | Sí | `http://dns-api.dns-p1.svc.cluster.local:8080` |
| `CHECKER_ID` | Health Checker | Sí | `checker-k8s-1` |
| `CHECKER_COUNTRY` | Health Checker | Sí | `CR` |
| `CHECKER_CITY` | Health Checker | Sí | `San Jose` |
| `CHECKER_LAT` | Health Checker | No | `9.9281` |
| `CHECKER_LON` | Health Checker | No | `-84.0907` |
| `HEALTH_CHECK_INTERVAL` | Health Checker | No | `60` (segundos) |

Si `FIREBASE_PROJECT_ID` o `FIREBASE_API_KEY` no están definidas, el DNS API termina inmediatamente con un mensaje de error.

---

## 6. Endpoints disponibles

### Para el DNS Interceptor

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/exists?domain=<dominio>` | Verifica si el dominio tiene registro en Firebase |
| GET | `/api/record?domain=<dominio>` | Retorna el registro DNS completo |
| GET | `/api/ip_health?ip=<ip>` | Verifica si una IP está marcada como healthy |
| GET | `/api/ip_to_country/lookup?ip=<ip>` | Retorna el código de país para una IP según los bloques CIDR registrados |
| GET | `/api/checkers` | Lista todos los checkers registrados con sus latencias (usado por round-trip) |
| POST | `/api/dns_resolver` | Reenvía un paquete DNS binario (BASE64) a 8.8.8.8 y retorna la respuesta |

**Ejemplo — GET /api/exists:**
```bash
curl "http://localhost:30080/api/exists?domain=single.test.local"
# {"exists":true}
```

**Ejemplo — GET /api/record:**
```bash
curl "http://localhost:30080/api/record?domain=weight.test.local"
# {"type":"weight","weighted_ips":[{"ip":"8.8.8.8","weight":70},{"ip":"1.1.1.1","weight":30}]}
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
| GET | `/api/checkers` | Lista todos los checkers registrados |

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

Todos los tipos de registro aceptan el campo opcional `health_check`:

- **TCP:** `{"type":"tcp","interval_s":30,"timeout_ms":3000,"retries":3,"port":80}`
- **HTTP:** `{"type":"http","interval_s":30,"timeout_ms":3000,"retries":3,"path":"/health","expected_codes":[200,204]}`

**Ejemplo — POST /api/records (tipo geo con health check TCP):**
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

**Nota sobre CIDR en URLs:** Gin no acepta `/` en parámetros de ruta. Los CIDRs usan `~` como separador en la URL. Por ejemplo, para `10.0.0.0/8` la URL es `10.0.0.0~8`.

---

### Sistema

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Health check del contenedor |

---

## 7. Pruebas realizadas

El sistema cuenta con **76 pruebas** en total: 27 del DNS API (Go), 27 del DNS Interceptor (C++), 6 del Health Checker (C) y 20 del DNS UI (Vitest + Testing Library), más pruebas de integración end-to-end con tráfico DNS real.

### Pruebas del DNS API (Go)

#### Correr todas las pruebas del API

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
=== RUN   TestDNSResolverHandler_ForwardsAndReturnsBase64Response
--- PASS: TestDNSResolverHandler_ForwardsAndReturnsBase64Response (0.07s)
...
PASS
ok  dns-api/tests  6.131s
```

#### UDP Forwarder

| Prueba | Qué verifica |
|---|---|
| `TestForwardDNSQuery_ReturnsResponse` | Envía query DNS real de google.com a 8.8.8.8, verifica que la respuesta tenga el bit QR=1 y al menos 12 bytes |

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

#### Handlers — Health Checker

| Prueba | Qué verifica |
|---|---|
| `TestIPHealthPostHandler_AcceptsVote` | Voto con todos los campos → 200 |
| `TestIPHealthPostHandler_Returns400WithoutFields` | Body vacío → 400 |
| `TestCheckersHandler_RegistersChecker` | Registro válido → 200 |
| `TestCheckersHandler_Returns400WithoutCheckerID` | Body vacío → 400 |

#### Handlers — DNS UI

| Prueba | Qué verifica |
|---|---|
| `TestListRecordsHandler_ReturnsList` | Respuesta 200 con campo `records` |
| `TestCreateUpdateDeleteRecord` | Crear → actualizar → eliminar un registro |
| `TestListIPToCountryHandler_ReturnsList` | Respuesta 200 con campo `entries` |
| `TestLookupIPToCountryHandler_ReturnsCountry` | IP `10.0.0.5` → `country: CR` |
| `TestCreateUpdateDeleteIPToCountry` | Crear → actualizar → eliminar CIDR `172.30.0.0/16` |

---

### Pruebas del DNS Interceptor (C++ / GoogleTest)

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

### Pruebas del DNS UI (Vitest)

#### Correr las pruebas

```bash
cd P1/dns-ui
npm install
npm test
```

Las pruebas también se ejecutan automáticamente durante el `docker build` antes del paso de compilación de Vite.

**Salida esperada:**

```
✓ src/tests/api.test.js          (4 tests)
✓ src/tests/FormFields.test.jsx  (7 tests)
✓ src/tests/DNSRecordForm.test.jsx (9 tests)
Test Files  3 passed (3)
     Tests  20 passed (20)
```

#### Detalle de pruebas del cliente HTTP (api.test.js)

| Prueba | Qué verifica |
|---|---|
| `api.get llama a fetch con la ruta correcta` | La URL construida incluye el path solicitado |
| `api.post usa método POST y envía JSON` | Method=POST, Content-Type=application/json, body serializado |
| `api.put usa método PUT` | Method=PUT |
| `api.del usa método DELETE` | Method=DELETE |

#### Detalle de pruebas de componentes (FormFields.test.jsx)

| Prueba | Qué verifica |
|---|---|
| `Field muestra label y children` | El texto del label es visible en el DOM |
| `Field muestra hint cuando se provee` | El texto de ayuda aparece bajo el campo |
| `Field no renderiza hint cuando falta` | Sin hint, no se renderiza el párrafo |
| `Btn ejecuta onClick al hacer clic` | El handler se llama exactamente una vez |
| `Btn queda deshabilitado con disabled=true` | El botón no es interactivo |
| `Btn no ejecuta onClick cuando está deshabilitado` | El handler no se llama |
| `Select llama a onChange al seleccionar` | El evento de cambio se propaga |

#### Detalle de pruebas del formulario (DNSRecordForm.test.jsx)

| Prueba | Qué verifica |
|---|---|
| `muestra campo Dominio en modo creación` | El input de dominio aparece cuando no hay `initial` |
| `oculta campo Dominio en modo edición` | El input de dominio no aparece cuando se pasa `initial` |
| `al seleccionar "multi" muestra lista de IPs` | Cambiar tipo activa el editor de lista |
| `al seleccionar "geo" muestra editor de países` | Cambiar tipo activa el editor de países |
| `al seleccionar "weight" muestra IP y Peso` | Cambiar tipo activa el editor con pesos |
| `al cambiar HC a TCP desaparece campo Path` | TCP limpia los campos exclusivos de HTTP |
| `con HC HTTP aparecen Path y Códigos` | El estado inicial muestra los campos HTTP |
| `onSave recibe payload correcto para single` | El payload incluye domain, type, ip y health_check |
| `botón Guardar deshabilitado con saving=true` | Durante el guardado el botón no es interactivo |

---

### Pruebas de integración end-to-end

#### Requisito previo

El cluster de kind debe estar corriendo con los pods en estado `1/1 Running` (ver sección 4). El interceptor está expuesto en el puerto 30053 UDP del host (mapeado desde el puerto 53 del host en `kind-cluster-demo.yaml`).

#### Todos los tipos de registro

```bash
# single — siempre la misma IP
nslookup -port=30053 single.test.local 127.0.0.1
# Esperado: Address: 8.8.8.8

# multi — round-robin cíclico
nslookup -port=30053 multi.test.local 127.0.0.1   # 8.8.8.8
nslookup -port=30053 multi.test.local 127.0.0.1   # 1.1.1.1
nslookup -port=30053 multi.test.local 127.0.0.1   # 8.8.4.4

# weight — distribución probabilística 70/30
nslookup -port=30053 weight.test.local 127.0.0.1
# Esperado: 8.8.8.8 (~70% de las veces) o 1.1.1.1 (~30%)

# geo — IP del país del cliente
nslookup -port=30053 geo.test.local 127.0.0.1
# Esperado: 8.8.8.8 (CR)

# round-trip — IP con menor latencia medida por el Health Checker
nslookup -port=30053 round-trip.test.local 127.0.0.1
# Esperado: IP con menor latencia reportada por checker-k8s-1

# dominio externo — forward a 8.8.8.8
nslookup -port=30053 github.com 127.0.0.1
# Esperado: IP real de GitHub
```

#### Prueba de concurrencia

```bash
for i in $(seq 1 20); do nslookup -port=30053 multi.test.local 127.0.0.1 & done; wait
```

Verifica que el interceptor maneja 20 queries en paralelo sin race conditions.

#### Prueba manual con curl — flujo completo

```bash
# 1. Crear registro
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"prueba.manual.local","type":"single","ip":"10.50.0.1"}'
# {"ok":true,"domain":"prueba.manual.local"}

# 2. Verificar que existe
curl "http://localhost:30080/api/exists?domain=prueba.manual.local"
# {"exists":true}

# 3. Obtener el registro
curl "http://localhost:30080/api/record?domain=prueba.manual.local"
# {"type":"single","ip":"10.50.0.1",...}

# 4. Eliminar
curl -X DELETE http://localhost:30080/api/records/prueba.manual.local
# {"ok":true}

# 5. Verificar que ya no existe
curl "http://localhost:30080/api/exists?domain=prueba.manual.local"
# {"exists":false}
```

#### Verificar los logs del sistema

```bash
kubectl logs -n dns-p1 -l app=dns-interceptor -f
kubectl logs -n dns-p1 -l app=dns-api -f
kubectl logs -n dns-p1 -l app=health-checker -f
```

---

## 8. Recomendaciones

1. **Usar `nslookup` o `dig` para probar el sistema completo.** Una vez que el DNS Interceptor esté corriendo, `nslookup -port=30053 single.test.local 127.0.0.1` es la prueba más directa de que todo el pipeline funciona.

2. **Levantar el DNS API primero antes que el Interceptor.** El Interceptor depende del API en su startup. Helm usa `initContainers` para esperar que el API responda antes de iniciar el Interceptor.

3. **No usar el puerto 53 en Linux sin deshabilitar `systemd-resolved` primero.** En Ubuntu/Debian, el servicio `systemd-resolved` ocupa el puerto 53 por defecto. Para liberarlo: `sudo systemctl disable systemd-resolved && sudo systemctl stop systemd-resolved`.

4. **Poblar la colección `ip_to_country` antes de probar el tipo `geo`.** Sin esos datos el lookup retorna país vacío y el Interceptor hace forward. Usar el script `firebase/seed.py`.

5. **Las IPs en los registros `round-trip` deben tener votos en `ip_health` para que el Health Checker tenga información de latencia.** Si el HC aún no ha corrido, el Interceptor no tendrá latencias reales y cae al primer IP de la lista.

6. **Usar `kubectl logs -n dns-p1 -l app=dns-api -f` para ver los logs del API en tiempo real.** Cada request queda registrado con método, ruta y código de respuesta.

7. **El cliente Firebase tiene timeout de 5 segundos en cada request.** Si Firebase no responde, el request al DNS API falla con 502. Verificar la conexión a internet y las credenciales si los logs muestran timeouts frecuentes.

8. **No mezclar el puerto 30080 con otros servicios en desarrollo local.** Si otro servicio ya usa ese puerto, ajustar el NodePort en el `values.yaml` antes de instalar con Helm.

9. **Para pruebas de rendimiento, Gin maneja concurrencia automáticamente** via goroutines — una por request. El cuello de botella real son las llamadas a Firebase, que tienen latencia de red.

10. **Mantener el archivo `.env` fuera del repositorio.** Las credenciales de Firebase no deben commitearse. Verificar que `.env` está en `.gitignore` antes de hacer push.

11. **Para agregar un nuevo tipo de registro DNS:** solo se necesita modificar `firebase/client.go` en la función `parseFirestoreDoc` para parsear los nuevos campos, y `dnsRecordToFirestore` para serializarlos. Los handlers no necesitan cambios.

12. **El Interceptor requiere `libstdc++` en la imagen runtime de Docker.** Alpine no lo incluye por defecto. Omitirlo causa errores de "symbol not found" al iniciar el contenedor a pesar de que la compilación haya sido exitosa.

13. **`stdout` en el contenedor del Interceptor debe estar sin buffering** para ver los logs en tiempo real. El Interceptor llama `setvbuf(stdout, nullptr, _IONBF, 0)` al inicio exactamente por esto.

---

## 9. Conclusiones

1. **Elegir Go para la DNS API resultó acertado en la práctica.** El modelo de goroutines manejó la concurrencia de múltiples requests sin pool de threads ni sincronización manual, lo que redujo significativamente la complejidad del componente más central del sistema.

2. **Separar el DNS Interceptor del DNS API simplifica el desarrollo.** Cada componente tiene una única responsabilidad: el API maneja persistencia y reenvío, el Interceptor maneja el protocolo DNS. Esto permite desarrollar y probar cada componente de forma independiente.

3. **Firebase Firestore con la REST API es funcional pero tiene limitaciones.** El formato propietario de los documentos (con tipos anidados como `{"stringValue": "..."}`) requiere serialización manual en ambas direcciones. Una librería cliente oficial simplificaría esto.

4. **Las pruebas de integración contra Firebase real son más confiables que los mocks para este tipo de sistema.** Los mocks habrían ocultado problemas reales de serialización, como el manejo del formato de Firestore o los casos de documentos vacíos.

5. **Docker multi-stage build reduce el tamaño de la imagen significativamente.** El binario Go compilado en `golang:1.22-alpine` y copiado a `alpine:3.19` resulta en una imagen de aproximadamente 15MB, comparado con los ~300MB de una imagen con el toolchain completo.

6. **El encoding BASE64 para paquetes DNS binarios es una solución simple y efectiva.** Permite transportar bytes arbitrarios sobre HTTP/JSON sin problemas de encoding. El overhead de ~33% es insignificante para paquetes DNS que raramente superan los 512 bytes.

7. **La validación mínima de 12 bytes para paquetes DNS (RFC 1035) evita errores difíciles de debuggear.** Un paquete malformado que llegara al UDP forwarder podría causar timeouts o respuestas incorrectas difíciles de rastrear.

8. **El timeout de 5 segundos en el cliente HTTP de Firebase es crítico.** Sin él, un Firebase no disponible colgaría indefinidamente todos los requests al DNS API, haciendo que el sistema entero dejara de responder.

9. **La convención de usar `~` en lugar de `/` para CIDRs en URLs es un workaround necesario que debe documentarse claramente.** Gin interpreta `/` como separador de segmento de ruta. Esta restricción no es obvia para los clientes del API.

10. **El patrón de mayoría simple para health voting es apropiado para el alcance del proyecto.** Con múltiples checkers en distintas regiones, una IP necesita más votos positivos que negativos para considerarse healthy. Esto maneja bien los falsos negativos de un checker con problemas de red.

11. **La arquitectura del proyecto demuestra cómo DNS puede funcionar sobre infraestructura moderna.** Los registros tipo `geo` y `round-trip` son análogos a las funcionalidades que servicios como AWS Route 53 o Cloudflare ofrecen en producción — distribución geográfica y routing por latencia.

12. **El script `seed.py` es esencial para el desarrollo.** Sin datos iniciales en Firebase, la mayoría de los tests de integración fallarían. Un script de seed reproducible garantiza que el estado inicial sea consistente en cualquier entorno.

13. **C++ con sockets POSIX permite implementar el servidor UDP con control total sobre el protocolo.** No hay capas de abstracción entre el binario DNS y el socket, lo que facilita verificar la corrección de los paquetes a nivel de bytes.

14. **Evitar una librería JSON en el Interceptor C++ es una opción viable.** El formato de respuesta del DNS API es lo suficientemente predecible como para extraer la información con búsquedas de string, sin complicar el build de CMake.

15. **Las pruebas unitarias del Interceptor usan bytes hardcodeados de paquetes DNS reales.** Esto garantiza que el parser funciona contra el formato exacto que `nslookup` y `dig` generan, no contra una representación simplificada.

16. **La separación entre `dns_lib` (librería) y `dns_interceptor` (binario) en CMake** permite que los tests linkeen directamente contra el código sin recompilar. GoogleTest se descarga con `FetchContent` durante el build de Docker.

17. **El Health Checker habla con el DNS API, no con Firebase directamente.** Esto evita duplicar la serialización de Firestore en C y mantiene Firebase oculto detrás del API como única fuente de verdad.

18. **C con sockets POSIX no-bloqueantes** (`O_NONBLOCK` + `select()`) es la técnica correcta para implementar timeouts en conexiones TCP. `select()` es POSIX estándar con comportamiento predecible entre sistemas operativos.

19. **Unity via CMake FetchContent evita incluir el framework en el repositorio.** Unity v2.5.2 se descarga durante el build del contenedor Docker, manteniendo el repo limpio sin sacrificar reproducibilidad.
