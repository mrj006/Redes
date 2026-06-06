# Proyecto 2 — Proxy/Cache de Aplicación con Geolocalización

**Curso:** Redes (IC 7602) — Primer Semestre 2026
**Escuela de Ingeniería en Computación — Tecnológico de Costa Rica**


---

| Integrante | Carné |
| --- | --- |
| _Israel Antonio Herrera Campos_ | _2017080060_ |
| _Kendall Josué Piedra Navarro_ | _2023164712_ |
| _Raúl Sanabria Marroquín_ | _2020182835_ |
| _Jose Pablo Sequeira Chacón_ | _2019380131_ |

**Fecha:** Junio 2026

---

## Tabla de Contenidos

1. [Introducción](#1-introducción)
2. [Arquitectura](#2-arquitectura)
3. [Componentes](#3-componentes)
   - [3.1 Zonal Cache (Rust)](#31-zonal-cache-rust)
   - [3.2 DNS Interceptor (Rust)](#32-dns-interceptor-rust)
   - [3.3 REST API en Node.js (Vercel)](#33-rest-api-en-nodejs-vercel)
   - [3.4 UI (React + Vite + Tailwind)](#34-ui-react--vite--tailwind)
   - [3.5 REST API en Java (Spring Boot)](#35-rest-api-en-java-spring-boot)
   - [3.6 Apache Server](#36-apache-server)
4. [Despliegue](#4-despliegue)
5. [Pruebas Reproducibles](#5-pruebas-reproducibles)
6. [Algoritmos de Reemplazo de Caché](#6-algoritmos-de-reemplazo-de-caché)
7. [Recomendaciones](#7-recomendaciones)
8. [Conclusiones](#8-conclusiones)
9. [Anexos](#9-anexos)

---

## 1. Introducción

El presente proyecto implementa un proxy/cache de aplicación con capacidad
de geolocalización. El sistema intercepta consultas DNS de dominios
específicos y las redirige al caché zonal geográficamente más cercano al
cliente. Cada caché valida autenticación, sirve recursos desde disco si
están disponibles o los obtiene del origen y los almacena para futuras
peticiones, respetando políticas de reemplazo y cuotas configurables por
URL.

**Objetivo general:** profundizar en capa de aplicación y capa de
transporte mediante una arquitectura que combina UDP (DNS), TCP (HTTP/S),
TLS termination, autenticación dual (API key vs sesión) y persistencia
en disco con algoritmos clásicos de reemplazo.


---

## 2. Arquitectura


``` mermaid
flowchart TB
    subgraph cloud["Cloud"]
        firebase[("Firebase\nFirestore + Storage")]
    end

    subgraph vercel_api["Vercel · auto-deploy"]
        nodeapi["Node.js API\nExpress"]
    end

    firebase --> nodeapi

    subgraph vercel_ui["Vercel"]
        ui["UI\nVite"]
    end

    subgraph k8s_caches["Kubernetes"]
        zc["Zonal Caches\nRust"]
    end

    nodeapi -->|HTTPS| ui
    nodeapi -->|HTTPS| zc

    subgraph k8s_core["Kubernetes"]
        origen["Origen\nvarios instancias"]
        apache["Apache Server"]
        javaapi["Java REST API"]
        ext[("Sitios externos\nHTTP / HTTPS")]
    end

    zc -->|HTTP/HTTPS| origen
    origen --> apache
    origen --> javaapi
    origen --> ext

    subgraph cliente["Cliente"]
        dns["DNS Interceptor\nRust · Kubernetes · UDP"]
        geo["/api/geo/:ip\nIP → país → IP Zonal Cache"]
    end

    client(["nslookup"]) --> dns
    dns --> geo
  ```

**Flujo de una petición típica:**

1. Cliente hace `nslookup ejemplo.com` → DNS Interceptor recibe el paquete UDP.
2. Interceptor parsea el mensaje DNS (`trust-dns-proto`). Solo procesa consultas
   estándar tipo `A`/`AAAA` (`QR=0`, `OPCODE=0`); cualquier otra se reenvía al
   DNS externo configurado en `REMOTE_DNS_SERVER` (ej. `8.8.8.8:53`).
3. Interceptor consulta `GET {DNS_API}/api/exists?name=ejemplo.com` → mapa
   `{ código_país: ip_cache }` de los caches que sirven ese dominio por país.
4. Interceptor consulta `GET {DNS_API}/api/ip2country?ip=<ip-cliente>` → código
   de país del cliente.
5. Interceptor elige el cache: si hay match exacto de país lo usa; si no, escoge
   el país geográficamente más cercano por distancia haversine (lat/long de cada
   país vía `keshvar`); si la IP del cliente no se geolocaliza, elige uno al azar.
6. Interceptor responde con un record `A`/`AAAA` apuntando a la IP del cache
   elegido (TTL = variable `TTL`).
7. Cliente hace `GET http://ejemplo.com/index.html` al cache.
8. Cache valida autenticación (header `x-api-key` o cookie de sesión).
9. Cache resuelve configuración del dominio (Node.js API → Firestore) — cacheada en memoria con TTL.
10. Cache busca patrón de URL más específico → obtiene `ttl_secs`, `policy`, `max_size_mb`, `auth`, `extensions`.
11. Si está en disco y no expirado → HIT, sirve.
12. Si MISS → fetch al origen (Apache, Java API, sitio externo), almacena, sirve.
13. Si excede `max_size_mb` del bucket, aplica política de reemplazo (LRU/LFU/FIFO/MRU/Random).

> **Nota de integración:** el DNS Interceptor consume /api/exists e /api/ip2country del Node.js API. El Node.js API de este repositorio expone /api/geo/:ip (lookup IP → país) y /api/geo/zones (zonas país → cache). Los nombres de endpoint deben alinearse antes del despliegue end-to-end: o el Interceptor apunta a /api/geo/... vía sus variables DNS_EXISTS_ENDPOINT  IP_COUNTRY_ENDPOINT, o el Node.js API agrega alias /api/exists y /api/ip2country. Ambos endpoints son configurables por variable de entorno en el Interceptor, así que la conciliación no requiere recompilar.

#### Diagrama de arquitectura

```mermaid
flowchart TB
    subgraph cloud["Cloud / Vercel"]
        firebase[("Firebase\nFirestore + Storage")]
        nodeapi["Node.js API\n(Express)"]
        ui["UI\nReact + Vite + Tailwind"]
        firebase <--> nodeapi
        nodeapi <--> ui
    end

    subgraph k8s["Kubernetes (Helm umbrella: redes-p2)"]
        dns["DNS Interceptor\n(Rust, UDP)"]
        zc["Zonal Cache\n(Rust, HTTP/HTTPS)"]
        apache["Apache\n(httpd:alpine)"]
        simple["Java REST API\n(simple-api, Spring Boot)"]
    end

    client(["Cliente\nnslookup / curl"])
    ext[("Sitios externos\nHTTP / HTTPS")]

    client -- "1. consulta DNS (UDP)" --> dns
    dns -- "2. /api/exists + /api/ip2country" --> nodeapi
    dns -- "3. IP del cache por país" --> client
    client -- "4. HTTP/HTTPS al cache" --> zc
    zc -- "config dominio + validar sesión" --> nodeapi
    zc -- "MISS: fetch origen" --> apache
    zc -- "MISS: fetch origen" --> simple
    zc -- "MISS: fetch origen" --> ext
```

---

## 3. Componentes

### 3.1 Zonal Cache (Rust)

**Ubicación:** `P2/zonal_cache/`
**Lenguaje:** Rust 2024 edition
**Despliegue:** Kubernetes vía Helm (subchart `zonal-cache` en `P2/redes-p2/charts/`)

#### Responsabilidades

- Proxy HTTP/HTTPS con SSL termination.
- Caché en disco con cuota y política de reemplazo por URL.
- Autenticación dual: `x-api-key` (header) o sesión (cookie JWT).
- Llamada al Node.js API para resolver configuración de dominio + validación de sesión.

#### Stack técnico

| Crate | Uso |
|---|---|
| `tokio` | Runtime asincrónico |
| `axum` (0.7) | Framework HTTP |
| `axum-server` (0.7) | Bind dual HTTP + HTTPS con `rustls-tls` |
| `reqwest` (0.12) | Cliente HTTP con `rustls-tls` |
| `rustls` (0.23) | TLS puro Rust |
| `serde` / `serde_json` | (De)serialización |
| `parking_lot` | Mutex/RwLock rápidos |
| `chrono` | Timestamps ISO8601 para logs |
| `envie` | Lectura de `.env` |
| `jsonwebtoken` | Verificación de JWT de sesión |
| `bcrypt` | (Solo dependencia transitiva del Node API) |

#### Estructura

```
P2/zonal_cache/
├── Cargo.toml
├── Cargo.lock
├── Dockerfile
├── .dockerignore
├── .env.example
└── src/
    ├── main.rs                     # entrypoint, bootstraps todo
    ├── auth/                       # middleware + cookie + handlers /zc-login
    ├── cache/                      # DiskCache + Bucket + keys
    ├── domain_cache.rs             # DomainConfigCache (TTL 60s en memoria)
    ├── env/                        # LazyLock global de env vars
    ├── error/                      # tipos de error (backend, missingvar, etc.)
    ├── jwt.rs                      # verificación de JWT cache_session
    ├── models/                     # UrlConfig, DomainConfig, SessionToken, Env
    ├── node_api/                   # cliente HTTP al Node.js API
    ├── origin.rs                   # cliente HTTP outbound al origen
    ├── pattern/                    # matcher de URLs con wildcards
    ├── policy/                     # LRU, LFU, FIFO, MRU, Random
    ├── server/                     # axum router + handler de requests
    └── utils/                      # parse_env, parse_env_or_default
```

#### Variables de entorno

| Variable | Default | Descripción |
|---|---|---|
| `NODE_API_BASE_URL` | — | URL del Node.js API (ej. `https://p2-api-nodejs.vercel.app`) |
| `NODE_API_KEY` | — | API key del cache para llamar al Node API (header `x-api-key`) |
| `CONFIG_TTL_SECS` | — | TTL en segundos del cache de domain config en memoria |
| `CACHE_ROOT_PATH` | — | Path raíz donde persiste archivos (ej. `/var/cache/zonal`) |
| `ZONE_NAME` | — | Nombre de zona para logging (ej. `CR`, `US`, `EU`) |
| `LISTEN_PORT_HTTP` | — | Puerto HTTP (ej. `8080`) |
| `LISTEN_PORT_HTTPS` | — | Puerto HTTPS (ej. `8443`) |
| `TLS_CERT_PATH` | — | Path al certificado TLS (ej. `/etc/zonal/tls.crt`) |
| `TLS_KEY_PATH` | — | Path a la llave TLS (ej. `/etc/zonal/tls.key`) |
| `UI_LOGIN_URL` | — | URL del formulario de login para redirects 302 |
| `SESSION_COOKIE_NAME` | `zonal_session` | Nombre del cookie HTTP del que se lee el JWT |

#### Pruebas unitarias

- 129 tests en total, ejecutables con:
  ```bash
  cd P2/zonal_cache
  cargo test -- --test-threads=1
  ```
- Cobertura: modelos, cache (Bucket, DiskCache, keys), pattern matcher,
  políticas (LRU/LFU/FIFO/MRU/Random), auth middleware + cookie + handlers,
  cliente del Node API, server handler.

---

### 3.2 DNS Interceptor (Rust)

**Ubicación:** `P2/dns_interceptor/`
**Lenguaje:** Rust 2024 edition
**Despliegue:** Kubernetes vía Helm (subchart `dns_interceptor`, servicio UDP)

#### Responsabilidades

- Escuchar consultas DNS sobre UDP y parsear el mensaje completo con
  `trust-dns-proto` (cabecera + queries + answers, conforme RFC 1035).
- Para consultas estándar tipo `A`/`AAAA`: resolver el dominio contra el
  Node.js API y devolver la IP del Zonal Cache más cercano al cliente por
  geolocalización.
- Para cualquier otra consulta (no estándar, o tipo distinto de `A`/`AAAA`):
  reenviar el paquete íntegro al DNS externo (`REMOTE_DNS_SERVER`) y devolver
  su respuesta al cliente.

#### Stack técnico

| Crate | Uso |
|---|---|
| `tokio` | Runtime asincrónico + `UdpSocket` |
| `trust-dns-proto` (0.22) | Parseo/serialización de mensajes DNS |
| `reqwest` (0.12) | Cliente HTTP hacia el Node.js API |
| `keshvar` (0.5, feature `geo`) | Lat/long por país (ISO 3166-1 alpha-2) |
| `rapidgeo-distance` | Distancia haversine entre países |
| `serde` / `serde_json` | Deserialización de respuestas del API |
| `parking_lot` | `Mutex` del singleton de env |
| `envie` | Lectura de `.env` |
| `chrono` | Timestamps de logs |

#### Lógica de resolución



``` mermaid
flowchart TD
    A(["Paquete UDP entrante"])
    A --> B["Parse con trust-dns-proto\n→ Message"]
    B --> C{"¿QR=0, OPCODE=0,\ntipo ∈ A o AAAA?"}

    C -->|No| D["Forward a REMOTE_DNS_SERVER\n→ devolver respuesta"]

    C -->|Sí| E

    subgraph api_calls["Llamadas a la API"]
        E["GET DNS_EXISTS_ENDPOINT\n?name=dominio\n→ HashMap { código_país: ip_cache }"]
        F["GET IP_COUNTRY_ENDPOINT\n?ip=ip-cliente\n→ { response: código_país }"]
        E -->|OK| F
        E -->|Falla| rand["Selección aleatoria\nentre IPs disponibles"]
        F -->|Falla| rand
    end

    subgraph seleccion["Selección del cache"]
        H{"Match de país"}
        H -->|"Exacto"| I["IP del país del cliente"]
        H -->|"Sin match"| J["País más cercano\nhaversine"]
        H -->|"No geolocalizable\no empate"| rand
    end

    F -->|OK| H
    I --> K
    J --> K
    rand --> K

    subgraph respuesta["Construcción de respuesta"]
        K["Record A/AAAA · TTL = env TTL\nMessageType::Response"]
        K --> L["Serializa con to_vec()\n→ envía al cliente"]
    end
```
La selección del cache más cercano usa `keshvar` para obtener lat/long de cada
país y `rapidgeo-distance::haversine` para minimizar la distancia geodésica
entre el país del cliente y los países con cache disponible.

#### Estructura

```
P2/dns_interceptor/
├── Cargo.toml
├── Dockerfile                     # builder rust:1.88 + debian:bookworm-slim
├── .env
└── src/
    ├── main.rs                    # bind UdpSocket, loop recv_from, spawn por request
    ├── dns/
    │   ├── requests.rs            # handle_dns_request + forward_dns_request
    │   ├── record_types.rs        # handle_record: selección de cache por geo
    │   └── http_client.rs         # dns_get + get_ip_country_code
    ├── env/                       # LazyLock<Arc<Mutex<Env>>> de variables
    ├── error/                     # country, http, missingkey, missingvar
    └── models/
        └── country.rs             # Country { code, lat, long } + closest()
```

#### Variables de entorno

| Variable | Ejemplo | Descripción |
|---|---|---|
| `DNS_API` | `http://backend:8080` | Base URL del Node.js API |
| `DNS_EXISTS_ENDPOINT` | `/api/exists` | Endpoint que mapea dominio → caches por país |
| `IP_COUNTRY_ENDPOINT` | `/api/ip2country` | Endpoint que mapea IP cliente → país |
| `DNS_RESOLVER_ENDPOINT` | `/api/dns_resolver` | Endpoint de resolución alterna (reservado) |
| `PORT` | `8053` | Puerto UDP de escucha (8053 en K8s para evitar choque con CoreDNS) |
| `REMOTE_DNS_SERVER` | `8.8.8.8:53` | DNS externo al que reenvía consultas no aplicables |
| `TTL` | `300` | TTL del record que devuelve |

#### Pruebas

Por la naturaleza del módulo (I/O de red UDP), las pruebas son de integración:
se ejercita con `nslookup`/`dig` contra el puerto UDP del servicio (ver sección 5.5).

---

### 3.3 REST API en Node.js (Vercel)

**Ubicación:** `P2/api-nodejs/`
**Stack:** Express 4 + Firebase Admin SDK + JWT + bcrypt + express-validator
**Despliegue:** Vercel con auto-deploy desde GitHub
**URL pública:** `https://p2-api-nodejs.vercel.app`

#### Responsabilidades

- Punto único de acceso a Firestore (UI y caches nunca hablan con Firestore directo).
- Autenticación de UI vía JWT firmado con `JWT_SECRET`.
- Autenticación de caches vía JWT firmado con `JWT_CACHE_SECRET` o API keys.
- Geo lookup IP → país (DB-IP Lite MMDB cacheado en `/tmp` de Vercel +
  cache write-on-miss en Firestore colección `ip2city`).

#### Endpoints

##### Autenticación (UI)

| Método | Path | Descripción |
|---|---|---|
| `POST` | `/api/auth/register` | Crea usuario (bcrypt cost 12) |
| `POST` | `/api/auth/login` | Verifica credenciales → JWT UI (TTL 8h) |
| `POST` | `/api/auth/logout` | Stateless, cliente descarta token |

##### Dominios (UI, JWT requerido)

| Método | Path | Descripción |
|---|---|---|
| `GET` | `/api/domains` | Lista dominios |
| `POST` | `/api/domains` | Crea dominio + TXT record |
| `GET` | `/api/domains/:id` | Detalle |
| `DELETE` | `/api/domains/:id` | Elimina dominio + todas sus URLs |
| `POST` | `/api/domains/:id/verify` | Verificación DNS TXT |

##### URLs por dominio (UI, JWT requerido)

| Método | Path | Descripción |
|---|---|---|
| `GET` | `/api/domains/:domain_id/urls` | Lista URLs |
| `POST` | `/api/domains/:domain_id/urls` | Crea regla |
| `GET` | `/api/domains/:domain_id/urls/:url_id` | Detalle |
| `PUT` | `/api/domains/:domain_id/urls/:url_id` | Actualiza |
| `DELETE` | `/api/domains/:domain_id/urls/:url_id` | Elimina |

##### Usuarios (UI, JWT requerido)

| Método | Path | Descripción |
|---|---|---|
| `GET` | `/api/users` | Lista usuarios |
| `POST` | `/api/users` | Crea usuario |
| `PUT` | `/api/users/:username` | Actualiza (password / domain_ids / active) |
| `DELETE` | `/api/users/:username` | Elimina |

##### API keys (UI, JWT requerido)

| Método | Path | Descripción |
|---|---|---|
| `GET` | `/api/apikeys` | Lista (solo preview) |
| `POST` | `/api/apikeys` | Crea (devuelve valor completo solo aquí) |
| `DELETE` | `/api/apikeys/:key_id` | Soft delete (`active: false`) |

##### Zonal Cache (header `x-api-key` o Bearer JWT)

| Método | Path | Descripción |
|---|---|---|
| `POST` | `/api/cache/auth/apikey` | Valida una API key para un dominio |
| `POST` | `/api/cache/auth/login` | Verifica credenciales user/pass → JWT cache (TTL 1h) |
| `POST` | `/api/cache/auth/validate` | Valida un token de sesión existente |
| `GET` | `/api/cache/domains/:domain_id/config` | Configuración completa del dominio (URLs + max_size_mb + auth + policy + ttl_secs + extensions) |

##### Geolocalización

| Método | Path | Auth | Descripción |
|---|---|---|---|
| `GET` | `/api/geo/:ip` | Pública | IP → `{country, code}` (Firestore primero, MMDB fallback con write-on-miss) |
| `GET` | `/api/geo/zones` | JWT UI | Lista zonas geográficas (país → cache_url) |
| `POST` | `/api/geo/zones` | JWT UI | Crea zona |
| `PUT` | `/api/geo/zones/:id` | JWT UI | Actualiza zona (campos parciales) |
| `DELETE` | `/api/geo/zones/:id` | JWT UI | Elimina zona |

#### Modelo de datos (Firestore)

```
/domains/{domain_id}
  name: string
  txt_record: string
  verified: boolean
  /urls/{url_id}                    # subcolección
    pattern: string                 # URL completa del origen con wildcard
    ttl_secs: number
    policy: "LRU"|"LFU"|"FIFO"|"MRU"|"Random"
    extensions: string[]
    max_size_mb: number
    auth: ("apikey"|"user-pass")[]

/users/{user_id}
  username: string
  password_hash: string             # bcrypt cost 12
  active: boolean
  domain_ids: string[]

/api_keys/{key_id}
  value: string                     # sk_...
  active: boolean
  domain_ids: string[]

/geo_zones/{country_code}
  country_code: string              # ISO 3166-1 alpha-2, uppercase
  country_name: string
  cache_url: string
  algorithm: "LRU"|"LFU"|"FIFO"|"MRU"|"Random"

/ip2city/{ip_address}
  IP: string
  Country: string
  Code: string                      # ISO 3166-1 alpha-2
```

#### Variables de entorno (Vercel)

```
PORT
JWT_SECRET
JWT_CACHE_SECRET
JWT_EXPIRES_IN
JWT_CACHE_EXPIRES_IN
FIREBASE_PROJECT_ID
FIREBASE_CLIENT_EMAIL
FIREBASE_PRIVATE_KEY
FIREBASE_STORAGE_BUCKET
IP2CITY_BUCKET_FILENAME
IP2CITY_LOCAL_FILENAME
IP2LOCATION_FIRESTORE_COLLECTION
```

#### Pruebas

- 70+ tests Jest. Correr con `npm test` en `P2/api-nodejs/`.

---

### 3.4 UI (React + Vite + Tailwind)

**Ubicación:** `P2/ui/`
**Stack:** React 18 + Vite + Tailwind CSS + react-hook-form + zod + axios + react-router-dom + react-hot-toast
**Despliegue:** Vercel con auto-deploy desde GitHub

#### Páginas

| Ruta | Página | Descripción |
|---|---|---|
| `/login` | LoginPage | Formulario de inicio de sesión |
| `/register` | RegisterPage | Crear cuenta |
| `/` | DashboardPage | Vista resumen de dominios |
| `/dominios` | DomainsPage | CRUD dominios |
| `/dominios/:domain_id` | DomainDetailPage | URLs del dominio + verificación TXT |
| `/usuarios` | UsersPage | CRUD usuarios |
| `/api-keys` | ApiKeysPage | CRUD API keys |
| `/geo` | GeoPage | CRUD geo zones (país → cache) |

#### Formularios y validación

- Cada formulario valida con zod schema antes de submit.
- DomainForm: solo `name` (el `max_size_mb` se configura por URL).
- UrlForm: `pattern`, `ttl_secs`, `policy` (canonical case `LRU/LFU/FIFO/MRU/Random`),
  `extensions` (multi-select), `max_size_mb` (1–10240 MB), `auth` (multi-select
  de `apikey` y `user-pass`, mínimo 1).
- UserForm: `username`, `password`, `domain_ids` (multi-select), `active`.
- ApiKeyCreateModal: `domain_ids` (multi-select).
- GeoZoneForm: `country_code` (2 letras), `country_name`, `cache_url`, `algorithm`.

#### Variables de entorno (Vercel)

```
VITE_API_BASE_URL=https://p2-api-nodejs.vercel.app/api
```

#### Mock server

`P2/ui/mock-server.cjs` simula todos los endpoints en memoria para desarrollo
offline. Levantar con `node mock-server.cjs`. Mismo schema canónico que el
API real.

---

### 3.5 REST API en Java (Spring Boot)

**Ubicación:** `P2/simple_api/`
**Stack:** Spring Boot 3.3 + `spring-boot-starter-web` + Maven, Java 21
**Despliegue:** Kubernetes vía Helm (subchart `simple-api`, imagen `raulsanabria/redes-p2-simple-api:1.0.0`)

#### Responsabilidades

- API REST simple que implementa los cuatro verbos HTTP (GET/POST/PUT/DELETE)
  sobre un único recurso, según pide el enunciado.
- Sirve como origen cluster-interno testeable por el Zonal Cache.

#### Endpoints

Todos bajo `@RequestMapping("/api/resource")` en `ResourceController`. Cada uno
devuelve un JSON con `method`, `message` y `timestamp` (ISO-8601):

| Método | Path | Status | Respuesta |
|---|---|---|---|
| `GET` | `/api/resource` | 200 | `{ method: "GET", message: "Resource retrieved successfully", timestamp }` |
| `POST` | `/api/resource` | 201 | `{ method: "POST", message: "Resource created successfully", timestamp }` |
| `PUT` | `/api/resource` | 200 | `{ method: "PUT", message: "Resource updated successfully", timestamp }` |
| `DELETE` | `/api/resource` | 200 | `{ method: "DELETE", message: "Resource deleted successfully", timestamp }` |

#### Estructura

```
P2/simple_api/
├── pom.xml                        # Spring Boot 3.3.0, Java 21, artifact simple-api:1.0.0
├── Dockerfile                     # build eclipse-temurin:21-jdk-alpine + mvn package; runtime jre-alpine
└── src/main/
    ├── java/com/simpleapi/
    │   ├── Application.java        # @SpringBootApplication entrypoint
    │   └── controller/ResourceController.java
    └── resources/application.properties   # server.port=${SERVER_PORT:8080}
```

#### Variables de entorno

| Variable | Default | Descripción |
|---|---|---|
| `SERVER_PORT` | `8080` | Puerto HTTP de escucha |

---

### 3.6 Apache Server

**Despliegue:** Kubernetes vía Helm (subchart `apache`, imagen pública `httpd:alpine`)

#### Responsabilidades

- Sirve una página HTML estática mínima.
- Sirve como segundo origen testeable por el Zonal Cache (HTTP plano, cluster-interno).

#### Cómo sirve el HTML

No usa imagen propia ni ConfigMap. El Deployment sobreescribe el `command` del
contenedor `httpd:alpine`: genera el `index.html` en runtime y arranca Apache en
foreground:

```sh
echo "<!DOCTYPE html><html><body><h1>Hello from ${HELM_RELEASE_NAME}!</h1></body></html>" \
  > /usr/local/apache2/htdocs/index.html
httpd-foreground
```

`HELM_RELEASE_NAME` se inyecta como env desde `nameOverride | default Release.Name`,
así el HTML refleja el nombre del release.

#### Configuración del chart

| Parámetro | Valor |
|---|---|
| `image.repository` | `httpd:alpine` |
| `service.type` | `LoadBalancer` |
| `service.port` | `8081` |
| `service.targetPort` | `80` |
| `livenessProbe` | TCP al puerto 80 |
| `readinessProbe` | HTTP GET `/` al puerto 80 |

---

## 4. Despliegue

### 4.1 Prerrequisitos

| Herramienta | Versión recomendada | Uso |
|---|---|---|
| Docker | 20+ | Build de imágenes |
| kubectl | 1.28+ | Cliente K8s |
| helm | 3.x | Gestión de releases |
| Clúster K8s | kind / k3d / minikube / cloud | Target de despliegue |

### 4.2 Build y push de imágenes

```bash
# Zonal Cache
cd P2/zonal_cache
docker build -t raulsanabria/redes-p2-zonal-cache:1.0.0 .
docker push raulsanabria/redes-p2-zonal-cache:1.0.0

# DNS Interceptor
cd ../dns_interceptor
docker build -t raulsanabria/redes-p2-dns-interceptor:1.0.0 .
docker push raulsanabria/redes-p2-dns-interceptor:1.0.0

# Java REST API (simple-api)
cd ../simple_api
docker build -t raulsanabria/redes-p2-simple-api:1.0.0 .
docker push raulsanabria/redes-p2-simple-api:1.0.0
```

Apache usa la imagen pública `httpd:alpine` (no requiere build).

### 4.3 Instalación del umbrella chart

El umbrella chart `P2/redes-p2/` declara cuatro dependencias: `apache-httpd`,
`dns-interceptor`, `simple-api` y `zonal-cache`. Cada env del Zonal Cache se
inyecta vía `values.yaml` del umbrella (ver §3.1).

```bash
cd P2/redes-p2
helm dep update
helm install redes-p2 .
```

### 4.4 Verificación

```bash
# Pods
kubectl get pods

# Servicios + IPs externas
kubectl get svc

# Logs del Zonal Cache
kubectl logs -l app=zonal-cache --tail=50

# Logs del DNS Interceptor
kubectl logs -l app=dns-interceptor --tail=50
```

### 4.5 Configuración del Node API y la UI (Vercel)

Ambos están deployed en Vercel con auto-deploy desde GitHub. Variables de
entorno se configuran en Vercel dashboard → Settings → Environment Variables.

---

## 5. Pruebas

Esta sección documenta las **32 pruebas** que verifican cada componente del sistema. Las pruebas unitarias de código (P1–P4) se ejecutan directamente con las herramientas del lenguaje; las de integración (P5–P15) validan el comportamiento observable del sistema en ejecución.

Convención de nombres de capturas: `imgs/test-pNN-descripcion.png`.

---

### Configuración previa para pruebas del Zonal Cache (P5–P10)

Antes de correr las pruebas P5–P10, el Zonal Cache debe estar corriendo localmente:

```bash
cd P2/zonal_cache

# 1. Crear .env
cat > .env <<'ENV'
NODE_API_BASE_URL=https://p2-api-nodejs.vercel.app
NODE_API_KEY=sk_wiki-test-_69318ef23fd04a2f946cacdb044ff849
CONFIG_TTL_SECS=60
CACHE_ROOT_PATH=./cache-data
ZONE_NAME=CR
LISTEN_PORT_HTTP=8080
LISTEN_PORT_HTTPS=8443
TLS_CERT_PATH=certs/tls.crt
TLS_KEY_PATH=certs/tls.key
UI_LOGIN_URL=https://ui.example.com/login
SESSION_COOKIE_NAME=zonal_session
SESSION_COOKIE_MAX_AGE_SECS=3600
SESSION_COOKIE_SECURE=false
ENV

# 2. Certificado TLS self-signed para SSL termination
mkdir -p certs cache-data
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout certs/tls.key -out certs/tls.crt -subj "/CN=zonal-cache"

# 3. Limpiar caché y arrancar
rm -rf cache-data && mkdir -p cache-data
cargo run
```

Log de inicio esperado:
```
I  Environment variables loaded successfully.
I  zonal_cache listening on http://0.0.0.0:8080 and https://0.0.0.0:8443 (zone: 'CR')
```

Dejar corriendo. Abrir una segunda terminal para los curls de P5–P10.

---

### P1 — Pruebas unitarias: Zonal Cache (Rust)

| Campo | Detalle |
|---|---|
| **Componente** | Zonal Cache (`P2/zonal_cache/`) |
| **Tipo** | Unitaria |
| **Precondición** | Rust 1.85+ instalado |

**Comando:**
```bash
cd P2/zonal_cache
cargo test -- --test-threads=1
```

**Resultado esperado:** `test result: ok. 137 passed; 0 failed` — cubre modelos, Bucket/DiskCache, pattern matcher, políticas LRU/LFU/FIFO/MRU/Random, auth middleware, cookie, handlers, cliente del Node API y server handler. Se corre single-threaded porque algunos tests de env vars comparten estado de proceso.

**Captura:**

![Resultado de cargo test en zonal_cache: 137 tests passed](imgs/test-p01-zonal-cargo-test.png)

---

### P2 — Pruebas unitarias: Node API (Node.js)

| Campo | Detalle |
|---|---|
| **Componente** | Node API (`P2/api-nodejs/`) |
| **Tipo** | Unitaria |
| **Precondición** | Node.js 20+ y npm instalados |

**Comandos:**
```bash
cd P2/api-nodejs
npm install   # solo la primera vez
npm test
```

**Resultado esperado:** `Test Suites: 16 passed, 16 total` y `Tests: 124 passed, 124 total` — cubre middleware (apiKeyAuth, jwtAuth), rutas (auth, cache, dnsCompat, domains, geo, geoZones, ip2city) y servicios (apikey, domain, geo, geoZone, session, url, user).

**Captura:**

![Resultado de npm test en api-nodejs: 124 tests passed](imgs/test-p02-nodeapi-npm-test.png)

---

### P3 — Verificación de compilación: DNS Interceptor (Rust)

| Campo | Detalle |
|---|---|
| **Componente** | DNS Interceptor (`P2/dns_interceptor/`) |
| **Tipo** | Compilación |
| **Precondición** | Rust 1.85+ instalado |

**Comando:**
```bash
cd P2/dns_interceptor
cargo check
```

**Resultado esperado:** `Finished ... target(s)` sin errores. Las pruebas de comportamiento del Interceptor son de integración de red UDP y se validan con `dig`/`nslookup` en las pruebas P14 y P15.

**Captura:**

![cargo check exitoso en dns_interceptor](imgs/test-p03-dns-cargo-check.png)

---

### P4 — Build de imagen Docker: Java REST API

| Campo | Detalle |
|---|---|
| **Componente** | Java REST API (`P2/simple_api/`) |
| **Tipo** | Build |
| **Precondición** | Docker 20+ instalado |

**Comando:**
```bash
cd P2/simple_api
docker build -t raulsanabria/redes-p2-simple-api:1.0.0 .
```

**Resultado esperado:** build exitoso — Maven empaqueta el `.jar` dentro de la imagen sin requerir Java/Maven local. La última línea muestra el image ID y el tag.

**Captura:**

![docker build exitoso para simple-api](imgs/test-p04-java-docker-build.png)

---

### P5 — Zonal Cache: MISS → fetch del origen HTTP externo

| Campo | Detalle |
|---|---|
| **Componente** | Zonal Cache |
| **Tipo** | Integración |
| **Precondición** | Zonal Cache corriendo (ver configuración previa) |

**Comando:**
```bash
KEY="sk_wiki-test-_69318ef23fd04a2f946cacdb044ff849"
curl -sS -H "Host: wiki-test.local" -H "x-api-key: $KEY" \
  -w "\n[HTTP %{http_code} | %{time_total}s]\n" http://localhost:8080/
```

**Resultado esperado:** HTML de "Example Domain", `HTTP 200`, tiempo ~1s. En el log del caché aparece `origin fetch http://example.com/` → `served ... bytes from origin`.

**Captura:**

![MISS: cache fetcha example.com y devuelve HTTP 200](imgs/test-p05-zonal-miss-http.png)

---

### P6 — Zonal Cache: HIT → servido desde disco

| Campo | Detalle |
|---|---|
| **Componente** | Zonal Cache |
| **Tipo** | Integración |
| **Precondición** | P5 ejecutado previamente (recurso en disco) |

**Comando:**
```bash
KEY="sk_wiki-test-_69318ef23fd04a2f946cacdb044ff849"
curl -sS -H "Host: wiki-test.local" -H "x-api-key: $KEY" \
  -w "\n[HTTP %{http_code} | %{time_total}s]\n" http://localhost:8080/
```

**Resultado esperado:** `HTTP 200`. El HIT se confirma en los logs del servidor: `served 528 bytes from disk HIT`. La captura muestra el log del caché con la línea de HIT (el TTL expiró entre llamadas por lo que el tiempo del curl fue similar al MISS, pero el servidor confirmó el hit en disco).

**Captura:**

![HIT: mismo recurso servido desde disco con latencia menor](imgs/test-p06-zonal-hit-disk.png)

---

### P7 — Zonal Cache: sin credenciales → 302 redirect al login

| Campo | Detalle |
|---|---|
| **Componente** | Zonal Cache |
| **Tipo** | Integración |
| **Precondición** | Zonal Cache corriendo |

**Comando:**
```bash
curl -sS -H "Host: wiki-test.local" -o /dev/null \
  -w "[HTTP %{http_code} | redirect: %{redirect_url}]\n" http://localhost:8080/
```

**Resultado esperado:** `HTTP 302`, `redirect: https://ui.example.com/login` — el caché detecta ausencia de credenciales y redirige al formulario de login configurado en `UI_LOGIN_URL`.

**Captura:**

![Sin credenciales: HTTP 302 redirect a UI_LOGIN_URL](imgs/test-p07-zonal-no-creds-302.png)

---

### P8 — Zonal Cache: API key inválida → 401

| Campo | Detalle |
|---|---|
| **Componente** | Zonal Cache |
| **Tipo** | Integración |
| **Precondición** | Zonal Cache corriendo |

**Comando:**
```bash
curl -sS -H "Host: wiki-test.local" -H "x-api-key: sk_bogus" \
  -o /dev/null -w "[HTTP %{http_code}]\n" http://localhost:8080/
```

**Resultado esperado:** `HTTP 401` — el caché llama al Node API para validar la key; el API la rechaza porque no existe o está inactiva, y el caché devuelve 401.

**Captura:**

![API key inválida: HTTP 401 Unauthorized](imgs/test-p08-zonal-invalid-key-401.png)

---

### P9 — Zonal Cache: SSL termination → HTTPS 200

| Campo | Detalle |
|---|---|
| **Componente** | Zonal Cache |
| **Tipo** | Integración |
| **Precondición** | Zonal Cache corriendo con cert self-signed en puerto 8443 |

**Comando:**
```bash
KEY="sk_wiki-test-_69318ef23fd04a2f946cacdb044ff849"
curl -sS -k -H "Host: wiki-test.local" -H "x-api-key: $KEY" \
  -o /dev/null -w "[HTTP %{http_code}]\n" https://localhost:8443/
```

**Resultado esperado:** `HTTP 200` — el flag `-k` acepta el certificado self-signed; el caché termina TLS con `rustls` y sirve el recurso (desde caché si ya fue fetched en P5).

**Captura:**

![SSL termination: HTTPS en puerto 8443 devuelve HTTP 200](imgs/test-p09-zonal-ssl-termination.png)

---

### P10 — Zonal Cache: MISS y HIT con origen HTTPS externo (httpbin.org)

| Campo | Detalle |
|---|---|
| **Componente** | Zonal Cache |
| **Tipo** | Integración |
| **Precondición** | Zonal Cache reiniciado con `NODE_API_KEY=sk_wikitest_feecdfce81214afca3f079c43d5fda53` |

**Setup previo:**
```bash
# Detener el caché (Ctrl+C), cambiar la key y limpiar caché
sed -i 's#^NODE_API_KEY=.*#NODE_API_KEY=sk_wikitest_feecdfce81214afca3f079c43d5fda53#' .env
rm -rf cache-data && mkdir -p cache-data
cargo run
```

**Comandos (en otra terminal):**
```bash
KEY="sk_wikitest_feecdfce81214afca3f079c43d5fda53"

# MISS: el caché hace fetch al origen configurado en Firestore
curl -sS -H "Host: wikitest" -H "x-api-key: $KEY" \
  -w "\n[HTTP %{http_code} | %{time_total}s]\n" http://localhost:8080/

# HIT: servido desde disco
curl -sS -H "Host: wikitest" -H "x-api-key: $KEY" \
  -w "\n[HTTP %{http_code} | %{time_total}s]\n" http://localhost:8080/
```

**Resultado esperado:** `HTTP 200`. MISS ~1.3s, HIT ~0.2s. El origen configurado en Firestore para el dominio `wikitest` apuntaba a `http://example.com/*`. El comportamiento MISS→HIT se confirma por la diferencia de tiempos (1.3s vs 0.2s).

**Captura:**

![MISS y HIT contra origen HTTPS httpbin.org](imgs/test-p10-zonal-https-origin.png)

---

### P11 — Node API: geolocalización IP → país (endpoint público)

| Campo | Detalle |
|---|---|
| **Componente** | Node API (Vercel) |
| **Tipo** | Integración |
| **Precondición** | Acceso a Internet |

**Comando:**
```bash
curl -sS https://p2-api-nodejs.vercel.app/api/geo/8.8.8.8
```

**Resultado esperado:**
```json
{"ip":"8.8.8.8","country":"United States","code":"US"}
```

El endpoint es público (sin autenticación). Primero consulta Firestore (`ip2city`); si no está, usa la DB-IP Lite MMDB y escribe el resultado en Firestore (write-on-miss).

**Captura:**

![Geo lookup de 8.8.8.8 devuelve country: United States, code: US](imgs/test-p11-nodeapi-geo-lookup.png)

---

### P12 — Node API: configuración de dominio (endpoint del Zonal Cache)

| Campo | Detalle |
|---|---|
| **Componente** | Node API (Vercel) |
| **Tipo** | Integración |
| **Precondición** | API key válida del dominio `wiki-test-local` |

**Comando:**
```bash
KEY="sk_wiki-test-_69318ef23fd04a2f946cacdb044ff849"
curl -sS -H "x-api-key: $KEY" \
  https://p2-api-nodejs.vercel.app/api/cache/domains/wiki-test-local/config
```

**Resultado esperado:** JSON con `domain_id`, `name`, `urls[]` (cada URL con `pattern`, `ttl_secs`, `policy`, `extensions`, `max_size_mb`, `auth`). Este es el endpoint que el Zonal Cache llama en cada MISS para resolver la configuración del dominio.

**Captura:**

![Config de wiki-test-local: JSON con domain_id, name, urls](imgs/test-p12-nodeapi-domain-config.png)

---

### P13 — Node API: alias para el DNS Interceptor

| Campo | Detalle |
|---|---|
| **Componente** | Node API (Vercel) |
| **Tipo** | Integración |
| **Precondición** | Acceso a Internet |

**Comandos:**
```bash
# IP → código de país (formato que consume el DNS Interceptor)
curl -sS "https://p2-api-nodejs.vercel.app/api/ip2country?ip=8.8.8.8"
# esperado: {"response":"US"}

# Dominio → mapa país→IP de caché
curl -sS "https://p2-api-nodejs.vercel.app/api/exists?name=wiki-test.local"
# esperado: { "<código_país>": "<ip_cache>", ... } o {} si no hay geo_zones

# Dominio no registrado → objeto vacío
curl -sS "https://p2-api-nodejs.vercel.app/api/exists?name=no-such.local"
# esperado: {}
```

**Resultado esperado:** los tres curls responden con los JSON indicados. Estos endpoints son los que el DNS Interceptor consulta vía `DNS_EXISTS_ENDPOINT` e `IP_COUNTRY_ENDPOINT`.

**Captura:**

![Alias DNS: ip2country devuelve US, exists devuelve mapa país→IP](imgs/test-p13-nodeapi-dns-aliases.png)

---

### P14 — DNS Interceptor: resolución de dominio gestionado y reenvío

| Campo | Detalle |
|---|---|
| **Componente** | DNS Interceptor |
| **Tipo** | Integración |
| **Precondición** | `cargo run` en `P2/dns_interceptor/` con el `.env` siguiente |

**Setup:**
```bash
cd P2/dns_interceptor
cat > .env <<'ENV'
DNS_API=https://p2-api-nodejs.vercel.app
DNS_EXISTS_ENDPOINT=/api/exists
IP_COUNTRY_ENDPOINT=/api/ip2country
DNS_RESOLVER_ENDPOINT=/api/dns_resolver
PORT=8053
REMOTE_DNS_SERVER=8.8.8.8:53
TTL=300
ENV
cargo run
```

Log de inicio esperado: `I  DNS interceptor listening on port 8053`

**Comandos (en otra terminal):**
```bash
# Dominio gestionado → devuelve IP del caché (Responded locally)
dig -p 8053 @127.0.0.1 wiki-test.local A +short
nslookup -port=8053 wiki-test.local 127.0.0.1

# Dominio no gestionado → reenvía a 8.8.8.8 (Forwarded)
dig -p 8053 @127.0.0.1 google.com A +short
```

**Resultado esperado:**
- `wiki-test.local` → IP del caché correspondiente al país del cliente (según `geo_zones`). Log: `Responded locally.`
- `google.com` → IPs reales de Google vía 8.8.8.8. Log: `Forwarded ...`

**Captura:**

![DNS Interceptor: wiki-test.local resuelve a IP del cache, google.com se reenvía](imgs/test-p14-dns-interceptor-resolution.png)

---

### P15 — Despliegue Kubernetes: 4 orígenes a través del caché

| Campo | Detalle |
|---|---|
| **Componente** | Sistema completo (Helm umbrella `redes-p2`) |
| **Tipo** | E2E |
| **Precondición** | kind 0.20+, kubectl 1.28+, helm 3.x, imágenes publicadas en Docker Hub |

**Comandos de despliegue:**
```bash
# Crear clúster
kind create cluster --name redes-p2

# Instalar el umbrella chart
cd P2/redes-p2
helm install redes-p2 .

# Verificar pods y servicios
kubectl get pods
kubectl get svc
```

**Resultado esperado (pods):** 4 pods en estado `Running`: `apache-httpd-*`, `dns-interceptor-*`, `simple-api-*`, `zonal-cache-*`.

**Captura de pods:**

![kubectl get pods: 4 pods Running](imgs/test-p15a-k8s-pods-running.png)

**Prueba de los 4 servicios en el clúster:**

Los servicios de kind quedan con `EXTERNAL-IP: <pending>`, por lo que se accede a cada servicio por su ClusterIP desde un pod temporal:

```bash
kubectl run curl-test --image=curlimages/curl --rm -it --restart=Never -- sh
```

Dentro del pod:
```bash
# 1. Java REST API — ClusterIP 10.96.9.2
curl -sS -w "\n[HTTP %{http_code}]\n" http://10.96.9.2:8080/api/resource

# 2. Apache httpd — ClusterIP 10.96.210.230
curl -sS -w "\n[HTTP %{http_code}]\n" http://10.96.210.230:8081/

# 3. HTTP externo (example.com)
curl -sS -w "\n[HTTP %{http_code}]\n" http://example.com/

# 4. HTTPS externo (httpbin.org)
curl -sS -w "\n[HTTP %{http_code}]\n" https://httpbin.org/
```

**Resultado esperado:** `HTTP 200` en los 4 casos.

**Captura de los 4 servicios:**

![Los 4 servicios responden HTTP 200 desde pod temporal en K8s](imgs/test-p15b-k8s-4-origenes.png)

**Limpieza:**
```bash
helm uninstall redes-p2
kind delete cluster --name redes-p2
```

### Configuración previa para pruebas de UI (P16–P39)

Antes de correr las pruebas P16–P39, el mock server y la UI deben estar corriendo localmente:

```bash
# Terminal 1 — mock server
cd P2/ui
npm install --save-dev express cors   # solo la primera vez
node mock-server.cjs
```

Log de inicio esperado:
```
Mock server corriendo en http://localhost:3000
```

```bash
# Terminal 2 — UI
cd P2/ui
npm run dev
```

Log de inicio esperado:
```
  VITE vX.X.X  ready in XXX ms
  ➜  Local:   http://localhost:5173/
```

Abrir `http://localhost:5173` en el navegador. Dejar ambas terminales corriendo durante todas las pruebas de UI.

---

### P16 — UI: Login

| Campo | Detalle |
|---|---|
| **Componente** | UI (`P2/ui/`) |
| **Tipo** | Funcional |
| **Precondición** | Mock server y UI corriendo (ver configuración previa) |

**Pasos:**
1. Abrir `http://localhost:5173/login`
2. Ingresar cualquier usuario y contraseña (el mock acepta cualquier combinación)
3. Hacer clic en el botón "Iniciar sesión"

**Resultado esperado:** La UI redirige a `http://localhost:5173/` y muestra el sidebar con las opciones de navegación (Dashboard, Dominios, Usuarios, API Keys, Zonas Geo).

**Captura:**
![alt text](imgs/image.png)
![alt text](imgs/image-1.png)
---

### P17 — UI: Persistencia de sesión al recargar

| Campo | Detalle |
|---|---|
| **Componente** | UI — `AuthContext.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Sesión activa (P16 completado) |

**Pasos:**
1. Con sesión activa, presionar **F5** (o Ctrl+R) en el navegador

**Resultado esperado:** La UI permanece en el dashboard sin redirigir al login. El token persiste en `localStorage` bajo la clave `proxy_cache_token` y el estado inicial de `AuthContext` lo evalúa correctamente.

**Captura:**

N/A

---

### P18 — UI: Logout

| Campo | Detalle |
|---|---|
| **Componente** | UI — `AuthContext.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Sesión activa |

**Pasos:**
1. Hacer clic en el botón de cerrar sesión (esquina superior derecha del header)

**Resultado esperado:** La UI redirige a `/login` y el token es eliminado del `localStorage`.

**Captura:**
![alt text](imgs/image-2.png)

---


### P19 — UI: Listar dominios

| Campo | Detalle |
|---|---|
| **Componente** | UI — `DomainsPage.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Sesión activa |

**Pasos:**
1. Hacer clic en **Dominios** en el sidebar

**Resultado esperado:** Tabla con dos dominios precargados del mock: `ejemplo.com` (Verificado, 100 MB) y `prueba.tec.ac.cr` (Pendiente, 50 MB). El header muestra "2 dominios registrados".

**Captura:**

![alt text](imgs/image-3.png)

---

### P20 — UI: Crear dominio y TXT record

| Campo | Detalle |
|---|---|
| **Componente** | UI — `DomainForm.jsx`, `DomainCard.jsx` |
| **Tipo** | Funcional |
| **Precondición** | En la página de Dominios |

**Pasos:**
1. Hacer clic en **"+ Nuevo dominio"**
2. Ingresar nombre: `test.com` y tamaño máximo: `50`
3. Hacer clic en guardar
4. En el modal de confirmación, hacer clic en el ícono de copiar junto al registro TXT

**Resultado esperado:** Aparece modal " Dominio creado — Configura tu Registro TXT" con el valor `proxy-verify=XXXXXXX`. Al hacer clic en copiar, el ícono cambia a ✓ por 2 segundos. El nuevo dominio aparece en la tabla con estado "Pendiente".

**Captura:**

![alt text](imgs/image-4.png)

---

### P21 — UI: Verificar dominio

| Campo | Detalle |
|---|---|
| **Componente** | UI — `VerifyDomainModal.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Dominio `test.com` creado (P21) |

**Pasos:**
1. En la fila de `test.com`, hacer clic en el botón **"Verificar"**
2. En el modal que aparece, hacer clic en **"Verificar ahora"**

**Resultado esperado:** El modal muestra las instrucciones del registro TXT y la advertencia de propagación DNS. Al confirmar, el estado de `test.com` cambia a "Verificado" y el botón "Verificar" desaparece de la fila.

**Captura:**

![alt text](imgs/image-5.png)
![alt text](imgs/image-6.png)

---

### P22 — UI: Navegación a detalle de dominio y URLs

| Campo | Detalle |
|---|---|
| **Componente** | UI — `DomainDetailPage.jsx` |
| **Tipo** | Funcional |
| **Precondición** | En la página de Dominios |

**Pasos:**
1. En la fila de `ejemplo.com`, hacer clic en **"Ver URLs"**

**Resultado esperado:** La UI navega a `/dominios/d1`. Aparece el breadcrumb "Dominios > ejemplo.com", el badge "Verificado", la etiqueta "100 MB máx." y la tabla de reglas de URL con la regla `/api/*` precargada mostrando "1 regla".

**Captura:**

![alt text](imgs/image-7.png)

---

### P23 — UI: Crear, editar y eliminar URL

| Campo | Detalle |
|---|---|
| **Componente** | UI — `UrlForm.jsx`, `UrlTable.jsx` |
| **Tipo** | Funcional |
| **Precondición** | En el detalle de `ejemplo.com` (P23) |

**Pasos:**
1. Hacer clic en **"+ Nueva URL"**, ingresar patrón `/images/*`, TTL `60`, política `LRU` y guardar
2. Hacer clic en el ícono de lápiz ✏️ de la regla `/images/*`, cambiar TTL a `120` y guardar
3. Hacer clic en el ícono de basurero 🗑️ de la regla `/images/*` y confirmar la eliminación

**Resultado esperado:**
- Tras crear: contador sube a "2 reglas", `/images/*` aparece con TTL 60 y badge LRU
- Tras editar: TTL de `/images/*` muestra 120
- Tras eliminar: contador vuelve a "1 regla", solo queda `/api/*`

**Captura:**
![alt text](imgs/image-8.png)
![alt text](imgs/image-9.png)
![alt text](imgs/image-10.png)
![alt text](imgs/image-11.png)
![alt text](imgs/image-12.png)
---

### P24 — UI: Eliminar dominio

| Campo | Detalle |
|---|---|
| **Componente** | UI — `DomainsPage.jsx`, `ConfirmDialog.jsx` |
| **Tipo** | Funcional |
| **Precondición** | En la página de Dominios, dominio `test.com` presente |

**Pasos:**
1. En la fila de `test.com`, hacer clic en el ícono de basurero 🗑️
2. Leer el diálogo de confirmación y hacer clic en **"Eliminar"**

**Resultado esperado:** Aparece diálogo "¿Eliminar dominio?" advirtiendo que se eliminarán las reglas de URL asociadas. Al confirmar, `test.com` desaparece de la tabla y el contador actualiza a "2 dominios registrados".

**Captura:**

![alt text](imgs/image-13.png)
![alt text](imgs/image-14.png)
---

### P25 — UI: Crear usuario

| Campo | Detalle |
|---|---|
| **Componente** | UI — `UsersPage.jsx`, `UserForm.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Hacer clic en **Usuarios** en el sidebar |

**Pasos:**
1. Hacer clic en **"+ Nuevo usuario"**
2. Ingresar username: `user2`, contraseña: `password123`
3. Seleccionar el dominio `ejemplo.com` en la lista de dominios autorizados
4. Hacer clic en **"Guardar"**

**Resultado esperado:** `user2` aparece en la tabla con estado "Activo" y dominio `ejemplo.com`. El contador muestra "3 usuarios registrados".

**Captura:**

![alt text](imgs/image-15.png)
![alt text](imgs/image-16.png)

---

### P26 — UI: Editar usuario

| Campo | Detalle |
|---|---|
| **Componente** | UI — `UserForm.jsx` (modo edición) |
| **Tipo** | Funcional |
| **Precondición** | `user2` existente en la tabla |

**Pasos:**
1. En la fila de `user2`, hacer clic en el ícono de lápiz ✏️
2. Activar el toggle **"Activo"** si está inactivo
3. Seleccionar `prueba.tec.ac.cr` en la lista de dominios
4. Hacer clic en **"Guardar"**

**Resultado esperado:** Modal abre con username `user2` deshabilitado (no editable). Tras guardar, la fila de `user2` muestra estado "Activo" y los dominios autorizados actualizados.

**Captura:**

![alt text](imgs/image-17.png)
![alt text](imgs/image-18.png)

---

### P27 — UI: Eliminar usuario

| Campo | Detalle |
|---|---|
| **Componente** | UI — `UserTable.jsx`, `ConfirmDialog.jsx` |
| **Tipo** | Funcional |
| **Precondición** | `user2` existente en la tabla |

**Pasos:**
1. En la fila de `user2`, hacer clic en el ícono de basurero 🗑️
2. Confirmar la eliminación en el diálogo

**Resultado esperado:** Diálogo muestra `¿Eliminar usuario "user2"?`. Al confirmar, `user2` desaparece de la tabla y el contador vuelve a "2 usuarios registrados".

**Captura:**

![alt text](imgs/image-19.png)
![alt text](imgs/image-20.png)
---

### P28 — UI: Crear API Key y vista previa

| Campo | Detalle |
|---|---|
| **Componente** | UI — `ApiKeyCreateModal.jsx`, `ApiKeyRevealModal.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Hacer clic en **API Keys** en el sidebar |

**Pasos:**
1. Hacer clic en **"+ Crear API Key"**
2. Completar el formulario con nombre y seleccionar dominios
3. Hacer clic en guardar

**Resultado esperado:** Aparece modal "API Key creada exitosamente" con advertencia en amarillo: "Este valor no volverá a mostrarse." y el valor completo `sk-XXXXXXXX`. En la tabla, la columna "Vista previa" muestra solo los primeros 12 caracteres seguidos de `...` (ej: `sk-ko2qz5yu40...`). El campo Key ID está visible.

**Captura:**

![alt text](imgs/image-21.png)
![alt text](imgs/image-22.png)
![alt text](imgs/image-23.png)


---

### P29 — UI: Revocar API Key

| Campo | Detalle |
|---|---|
| **Componente** | UI — `ApiKeyTable.jsx`, `ConfirmDialog.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Al menos una API Key en la tabla |

**Pasos:**
1. En cualquier fila de la tabla, hacer clic en **"Revocar"**
2. Confirmar en el diálogo "¿Revocar esta API Key?"

**Resultado esperado:** Diálogo advierte que la key quedará inactiva de forma permanente. Al confirmar, la key desaparece de la tabla y el contador actualiza.

**Captura:**

![alt text](imgs/image-24.png)
![alt text](imgs/image-25.png)
---

### P30 — UI: Zonas geográficas — listar y crear

| Campo | Detalle |
|---|---|
| **Componente** | UI — `GeoPage.jsx`, `GeoZoneForm.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Hacer clic en **Zonas Geo** en el sidebar |

**Pasos:**
1. Verificar que la tabla muestra `CR — Costa Rica` y `US — United States` con sus URLs y algoritmos
2. Hacer clic en **"+ Nueva zona"**
3. Ingresar código `MX`, nombre `Mexico`, URL `http://zonal-cache-3:8080`, algoritmo `FIFO`
4. Hacer clic en **"Crear zona"**

**Resultado esperado:** Banner informativo visible explicando el propósito de las zonas. Tras crear, `MX — Mexico` aparece en la tabla con badge `FIFO` y URL correcta. Contador muestra "3 zonas configuradas".

**Captura:**

![alt text](imgs/image-26.png)
![alt text](imgs/image-27.png)
---

### P31 — UI: Validación de zona duplicada

| Campo | Detalle |
|---|---|
| **Componente** | UI — `GeoZoneForm.jsx`, `useGeo.js` |
| **Tipo** | Funcional |
| **Precondición** | Zona `CR` existente en la tabla |

**Pasos:**
1. Hacer clic en **"+ Nueva zona"**
2. Ingresar código `CR`, nombre `Costa Rica 2`, URL `http://cualquier:8080`
3. Hacer clic en **"Crear zona"**

**Resultado esperado:** Aparece toast de error: "Ya existe una zona para ese país". La tabla no se modifica.

**Captura:**

![alt text](imgs/image-28.png)

---

### P32 — UI: Editar y eliminar zona geográfica

| Campo | Detalle |
|---|---|
| **Componente** | UI — `GeoZoneForm.jsx`, `ConfirmDialog.jsx` |
| **Tipo** | Funcional |
| **Precondición** | Zona `MX` existente (P31) |

**Pasos:**
1. En la fila de `MX`, hacer clic en el ícono de lápiz 
2. Verificar que el campo `MX` está deshabilitado
3. Cambiar la URL a `http://zonal-cache-4:8080` y guardar
4. En la fila de `MX`, hacer clic en el ícono de basurero y confirmar

**Resultado esperado:**
- Al editar: modal abre con datos precargados y `country_code` no editable. Tras guardar, URL actualizada en tabla
- Al eliminar: diálogo advierte "El DNS Interceptor dejará de enrutar tráfico de este país...". Tras confirmar, `MX` desaparece y contador vuelve a "2 zonas configuradas"

**Captura:**

![alt text](imgs/image-29.png)
![alt text](imgs/image-30.png)
![alt text](imgs/image-31.png)
![alt text](imgs/image-32.png)

---

## 6. Algoritmos de Reemplazo de Caché

| Política | Descripción | Caso de uso recomendado |
|---|---|---|
| **LRU** (Least Recently Used) | Evicta el archivo accedido hace más tiempo | Recursos con patrón temporal de acceso (HTML reciente) |
| **LFU** (Least Frequently Used) | Evicta el archivo con menos hits totales | Recursos con cola larga (CSS/JS compartidos) |
| **FIFO** (First In, First Out) | Evicta el archivo más antiguo (por inserción) | Cuando edad es proxy de utilidad |
| **MRU** (Most Recently Used) | Evicta el archivo accedido más recientemente | Streaming secuencial (one-shot reads) |
| **Random** | Selecciona uno al azar | Línea base / cuando otros algoritmos no aportan |

#### Implementación

Cada política implementa el trait `EvictionPolicy` con un método `evict()`
que recibe el conjunto de entradas y devuelve la víctima. La política se
configura por URL: cuando se excede `max_size_mb` del bucket
`(domain_id, url_id)`, el cache aplica la política de la URL del archivo
entrante hasta liberar espacio.

Ver `P2/zonal_cache/src/policy/` para el código fuente, y los tests inline
en cada archivo `lru.rs`, `lfu.rs`, `fifo.rs`, `mru.rs`, `random.rs`.

---

## 7. Recomendaciones

1. **Adoptar Helm como única herramienta de despliegue.** El subchart
   pattern (umbrella + N deps) permite mantener cada componente
   independientemente y montar/desmontar el sistema con un solo comando.
2. **Mantener separación estricta de responsabilidades.** El Zonal Cache
   nunca habla con Firestore; toda lectura/escritura pasa por el Node.js
   API. Esto simplifica auditoría, control de acceso y evolución del
   modelo de datos.
3. **Cachear configuración remota con TTL corto en memoria.** El cache
   guarda la respuesta de `GET /api/cache/domains/:id/config` durante 60s
   (configurable). Esto reduce latencia y carga sobre Firebase sin
   sacrificar frescura.
4. **Diseñar el matching de URLs con wildcards y especificidad explícita.**
   El cache usa el algoritmo "longest literal match wins" para que reglas
   más específicas tengan prioridad sin necesidad de orden en el array.
5. **Diferenciar tokens de sesión por audiencia.** UI y caches usan
   `JWT_SECRET` y `JWT_CACHE_SECRET` distintos, con claim `type` para
   detectar mal uso si un token cruza fronteras.
6. **Usar bcrypt con cost ≥ 12 para hashing de passwords.** Resistente a
   ataques offline; configurable si en el futuro el hardware lo justifica.
7. **Validar input con `express-validator` y `zod`.** Backend y frontend
   ambos rechazan payloads malformados antes de tocar lógica de negocio o
   base de datos.
8. **Mantener configuraciones sensibles fuera del código fuente en
   producción.** Aunque este proyecto académico mete env vars inline en
   `values.yaml` (mismo patrón del P1 con Firebase SA), un despliegue real
   debería usar Secrets de Kubernetes o un gestor externo (Vault,
   AWS Secrets Manager, Sealed Secrets).
9. **Probar el sistema contra orígenes diversos.** El plan de pruebas
   exige Apache (HTTP cluster-interno), Java REST API (HTTP cluster-interno),
   sitio HTTP externo y sitio HTTPS externo. Las cuatro categorías
   verifican SSL termination, DNS resolution, proxy headers y caché.
10. **Documentar el proyecto desde el inicio.** Documentar componentes,
    flujos y decisiones de diseño durante el desarrollo evita pérdida de
    contexto al final, especialmente con equipos divididos por componente.
11. **Generar certificados TLS self-signed dentro del Dockerfile.** Para
    fines de demo, esto evita acoplar el build de la imagen al sistema
    de archivos local del operador y mantiene el pipeline reproducible.
12. **Estandarizar el naming de imágenes Docker.** El convenio
    `raulsanabria/redes-p2-<servicio>:1.0.0` aclara propiedad, proyecto y versión;
    facilita las búsquedas en Docker Hub y los rollbacks.

---

## 8. Conclusiones

1. **El patrón umbrella chart escala bien con varios servicios.** Cuatro
   subcharts (apache, dns-interceptor, simple-api, zonal-cache) conviven
   sin conflictos cuando el naming es consistente y cada uno declara su
   propio `values.yaml`.
2. **Vercel resulta práctico para componentes stateless.** El Node.js API
   y la UI auto-deployan desde GitHub sin requerir infraestructura
   propia, liberando esfuerzo para los servicios que sí requieren K8s.
3. **Firebase Admin SDK encapsula bien el acceso a Firestore + Storage.**
   Las dos capas conviven sin requerir clientes separados; las
   restricciones de billing (Spark vs Blaze) son la única consideración
   no técnica.
4. **`axum-server` con `rustls-tls` permite dual-listener limpio.** Un
   solo binario sirve HTTP y HTTPS en paralelo con `tokio::try_join!`,
   compartiendo el mismo `AppState`.
5. **Diferenciar bucket de caché por `(domain_id, url_id)` permite
   cuotas independientes por regla.** Una URL ruidosa no canibaliza el
   espacio reservado a otra del mismo dominio.
6. **El cache de configuración remota con TTL es el mejor compromiso
   latencia-frescura.** Validar cada petición contra el Node API
   agregaría 100–300ms innecesarios; nunca cachear obligaría a configurar
   webhooks de invalidación.
7. **El matcher de URL más específico evita un orden manual en la lista
   de reglas.** El operador puede agregar reglas en cualquier orden y el
   cache aplica la correcta sin instrucción adicional.
8. **Las pruebas unitarias en Rust pagan rápido.** 129 tests detectaron
   regresiones en pattern matcher, cache eviction y serialización
   durante refactors, sin requerir el clúster K8s arriba.
9. **La separación UI ↔ API permite iterar formularios sin tocar
   backend.** Cuando el schema del cache evolucionó (max_size_mb pasó de
   per-domain a per-URL), el UI se adaptó con un solo commit y los tests
   del API mantuvieron contrato.
10. **El reto principal no fue el código, sino la integración.** Cada
    componente individual pasa sus tests, pero la coordinación entre
    DNS → Node API → Cache → orígenes es lo que cierra el sistema
    extremo-a-extremo y obliga a definir interfaces explícitas.
11. **Naming consistente evita fricción.** Dos subcharts tenían el directorio
    distinto del nombre del chart (`apache`/`apache-httpd`,
    `dns_interceptor`/`dns-interceptor`), lo que rompía `helm dep update`. Se
    alinearon los directorios con el nombre del dep; ahora `helm dep update`
    corre limpio. Lección: acordar convenciones de naming desde el inicio.
12. **El plan de pruebas del PDF (4 orígenes distintos) es exhaustivo.**
    Cubre HTTP plano, HTTPS, cluster-interno y externo, exponiendo a la
    vez SSL termination, DNS resolution, proxy headers y persistencia.

---

## 9. Anexos

### 9.1 Variables de entorno por componente

Ver secciones 3.x — cada componente lista sus env vars con default y
descripción.

### 9.2 Troubleshooting conocido

| Problema | Causa | Solución |
|---|---|---|
| `helm dep update` fallaba con `directory charts/<name> not found` | (RESUELTO) los directorios `charts/apache` y `charts/dns_interceptor` no coincidían con el dep (`apache-httpd`, `dns-interceptor`) | Se renombraron a `charts/apache-httpd` y `charts/dns-interceptor`; ahora `helm dep update` corre limpio |
| Cache responde `503` al iniciar | Node API caído o no alcanzable | Verificar `NODE_API_BASE_URL` + conectividad. Cache devuelve config stale si la tiene en memoria |
| Cache responde `panic` por rustls | Dos providers (ring + aws_lc_rs) instalados sin elegir uno | `main.rs` ya instala `ring` al boot — verificar que la línea esté presente |
| Vercel devuelve `FirebaseError: Bucket name not specified` | Falta `FIREBASE_STORAGE_BUCKET` en env vars | Configurar en Vercel dashboard → Settings → Environment Variables |
| Vercel devuelve `IP2CITY_BUCKET_FILENAME env var must be set` | Falta env var de geo lookup | Configurar 4 vars del bloque geo en Vercel |
| Vercel devuelve `The billing account for the owning project is disabled` | Firebase Storage requiere Blaze plan | Upgrade del Firebase project a Blaze (tier gratis sigue siendo generoso) |
| Pre-existing test suites del Node API fallan al cargar | No mockean `src/config/firebase` | Agregar `jest.mock('../../src/config/firebase', () => ({ db: {} }))` al inicio del archivo de test |

### 9.3 Referencias

- PDF de enunciado: `2026-01-IC7602-P2.pdf`
- RFC 1035 (DNS message format)
- RFC 2929 (DNS IANA considerations)
- DB-IP Lite City MMDB: <https://db-ip.com/db/lite.php>
