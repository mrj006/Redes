# Proyecto 2 — Proxy/Cache de Aplicación con Geolocalización

**Curso:** Redes (IC 7602) — Primer Semestre 2026
**Escuela de Ingeniería en Computación — Tecnológico de Costa Rica**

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

**Valor del proyecto:** 20% de la nota final del curso.

---

## 2. Arquitectura

```
                        ┌──────────────┐
            Cloud       │   Firebase   │
                        │  (Firestore  │
                        │   + Storage) │
                        └──────┬───────┘
                               │
                       ┌───────┴────────┐
                       │  Node.js API   │  ← Vercel (auto-deploy)
                       │   (Express)    │
                       └──┬──────────┬──┘
                          │          │
                  HTTPS   │          │  HTTPS
                          │          │
              ┌───────────▼──┐   ┌───▼──────────────┐
              │   UI (Vite)  │   │  Zonal Caches    │
              │   (Vercel)   │   │  (Rust, K8s)     │
              └──────────────┘   └────┬─────────────┘
                                      │
                                      │  HTTP/HTTPS
                                      │
              ┌──────────┐    ┌───────▼───────┐    ┌──────────┐
              │  Apache  │◄───┤    Origen     ├───►│  Java    │
              │  Server  │    │   (varios)    │    │ REST API │
              │  (K8s)   │    └───────┬───────┘    │  (K8s)   │
              └──────────┘            │            └──────────┘
                                      │
                              ┌───────▼───────┐
                              │ Sitios extern │
                              │  HTTP / HTTPS │
                              └───────────────┘

                  ┌──────────────────────────────┐
        Cliente   │    DNS Interceptor (UDP)     │
        ────────►│    (Rust, K8s)               │
        nslookup  └──────────────┬───────────────┘
                                 │
                  ┌──────────────▼───────────────┐
                  │  Consulta /api/geo/:ip       │
                  │  →  pais  →  Zonal Cache IP  │
                  └──────────────────────────────┘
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

> **Nota de integración:** el DNS Interceptor consume `/api/exists` e
> `/api/ip2country` del Node.js API. El Node.js API de este repositorio expone
> `/api/geo/:ip` (lookup IP → país) y `/api/geo/zones` (zonas país → cache). Los
> nombres de endpoint deben alinearse antes del despliegue end-to-end: o el
> Interceptor apunta a `/api/geo/...` vía sus variables `DNS_EXISTS_ENDPOINT` /
> `IP_COUNTRY_ENDPOINT`, o el Node.js API agrega alias `/api/exists` y
> `/api/ip2country`. Ambos endpoints son configurables por variable de entorno
> en el Interceptor, así que la conciliación no requiere recompilar.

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

> El diagrama Mermaid se renderiza directamente en GitHub. Para la entrega en
> PDF puede exportarse a `imgs/arquitectura.png` desde cualquier visor Mermaid.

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

```
Paquete UDP entrante
  │
  ├─ Parse con trust-dns-proto → Message
  │
  ├─ ¿QR=0, OPCODE=0, tipo ∈ {A, AAAA}?
  │     NO → forward a REMOTE_DNS_SERVER, devolver respuesta
  │     SÍ ↓
  │
  ├─ GET {DNS_API}{DNS_EXISTS_ENDPOINT}?name=<dominio>
  │     → HashMap { código_país: ip_cache }
  │     (si falla la llamada → forward al DNS externo)
  │
  ├─ GET {DNS_API}{IP_COUNTRY_ENDPOINT}?ip=<ip-cliente>
  │     → { "response": "<código_país>" }
  │     (si falla → selección aleatoria entre las IPs disponibles)
  │
  ├─ Selección del cache:
  │     1. match exacto del país del cliente → usa esa IP
  │     2. sin match → país más cercano por distancia haversine
  │     3. IP no geolocalizable o empate → IP aleatoria
  │
  └─ Construye record A/AAAA (TTL = env TTL), set MessageType::Response,
     serializa con to_vec(), envía al cliente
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

> **Nota:** existe en la rama `Java-API` una variante alterna en `P2/rest-api/`
> (CRUD del recurso `Book`). El umbrella chart despliega el subchart `simple-api`
> (`P2/simple_api/`, `ResourceController`), por lo que esa es la versión canónica
> para la entrega.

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

> **Nota:** el `Chart.yaml` del subchart se llama `apache-httpd` pero el
> directorio es `apache`. El dep en el umbrella `Chart.yaml` se declara como
> `apache-httpd`, lo que rompe `helm dep update` (ver Troubleshooting 9.2).

---

## 4. Despliegue

### 4.1 Prerrequisitos

| Herramienta | Versión recomendada | Uso |
|---|---|---|
| Docker | 20+ | Build de imágenes |
| `kubectl` | 1.28+ | Cliente K8s |
| `helm` | 3.x | Gestión de releases |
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

> **Importante (deuda conocida):** los directorios de dos subcharts no coinciden
> con el nombre declarado en el dep del umbrella `Chart.yaml`:
> `charts/apache/` (Chart name `apache-httpd`) y `charts/dns_interceptor/`
> (dep name `dns-interceptor`). Esto hace fallar `helm dep update` con
> `directory charts/<nombre> not found`. Como los subcharts son locales,
> `helm template .` y `helm install .` renderizan correctamente sin ejecutar
> `helm dep update`. Para arreglarlo de raíz, alinear nombre de directorio y dep
> (renombrar `charts/apache` → `charts/apache-httpd` y `charts/dns_interceptor`
> → `charts/dns-interceptor`, o cambiar los nombres en el `Chart.yaml`).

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

## 5. Pruebas Reproducibles

### 5.1 Pruebas del Zonal Cache contra Java REST API

> **TODO:** sustituir `<IP>` por la IP real del Service del Zonal Cache.
> Sustituir `<API_KEY>` por una key válida creada desde la UI.

```bash
# MISS → fetch del Java API (ResourceController /api/resource) → cache → 200
curl -sS -H "x-api-key: <API_KEY>" http://<IP>:8080/api/resource

# HIT → mismo response, latencia menor
curl -sS -H "x-api-key: <API_KEY>" http://<IP>:8080/api/resource
```

### 5.2 Pruebas del Zonal Cache contra Apache

```bash
curl -sS -H "x-api-key: <API_KEY>" http://<IP>:8080/index.html
```

### 5.3 Pruebas del Zonal Cache contra sitio HTTP externo

```bash
curl -sS -H "x-api-key: <API_KEY>" "http://<IP>:8080/" \
  -H "Host: example.com"
```

### 5.4 Pruebas del Zonal Cache contra sitio HTTPS externo

```bash
curl -sS -k -H "x-api-key: <API_KEY>" "https://<IP>:8443/wiki/Rust_(programming_language)" \
  -H "Host: en.wikipedia.org"
```

### 5.5 Pruebas del DNS Interceptor

El servicio escucha UDP en el puerto `8053` (no el 53, para no chocar con
CoreDNS dentro del clúster). Sustituir `<DNS_IP>` por la IP del Service.

```bash
# Dominio configurado → debe responder con la IP del cache más cercano por país
nslookup -port=8053 ejemplo.com <DNS_IP>

# Equivalente con dig (consulta tipo A sobre UDP en puerto 8053)
dig -p 8053 @<DNS_IP> ejemplo.com A +short

# Consulta NO estándar (ej. tipo TXT) → debe reenviarse al DNS externo (8.8.8.8)
dig -p 8053 @<DNS_IP> google.com TXT
```

Verificar en los logs del pod (`kubectl logs -l app=dns-interceptor`):
- `Responded locally.` cuando resolvió contra el Node API + geolocalización.
- `Forwarded to API.` / `Forwarded as ...` cuando reenvió al DNS externo.

### 5.6 Pruebas de la UI

1. Abrir `https://p2-ui.vercel.app/login`
2. Login con credenciales válidas → redirect a `/`
3. Navegar a Dominios → crear dominio → verificar TXT
4. Entrar al dominio → crear regla de URL con `max_size_mb` + `auth` + `policy`
5. Navegar a API Keys → crear key para el dominio → copiar valor
6. Usar la key en los curls de 5.1–5.4
7. Navegar a Geo → configurar país → cache_url

### 5.7 Pruebas del Node API directamente

```bash
# Geo lookup (público)
curl https://p2-api-nodejs.vercel.app/api/geo/8.8.8.8

# Auth + listar dominios
curl -X POST https://p2-api-nodejs.vercel.app/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"..."}'

curl https://p2-api-nodejs.vercel.app/api/domains \
  -H "Authorization: Bearer <JWT>"
```

### 5.8 Pruebas de algoritmos de reemplazo

Para verificar que cada política se aplica correctamente:

1. Crear 5 reglas de URL con `max_size_mb=1` (1 MB de cuota cada una) y
   `policy` diferente (LRU/LFU/FIFO/MRU/Random).
2. Llenar el bucket con archivos hasta exceder la cuota.
3. Capturar logs del cache → verificar que evicción coincide con la política
   esperada según patrón de acceso.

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

Mínimo 10 según rúbrica.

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

Mínimo 10 según rúbrica.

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
11. **Naming consistente reduce fricción en merges.** El subchart `apache`
    con chart name `apache-httpd` y dir `apache` muestra cómo divergencias
    pequeñas rompen `helm dep update`. Acordar convenciones al inicio
    habría evitado deuda.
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
| `helm dep update` falla con `directory charts/apache-httpd not found` (y/o `dns-interceptor`) | Inconsistencia entre dep name y nombre de directorio en dos subcharts: `charts/apache` (dep `apache-httpd`) y `charts/dns_interceptor` (dep `dns-interceptor`) | Renombrar los directorios para que coincidan con el dep, o ajustar los nombres en el `Chart.yaml`. `helm template .` / `helm install .` renderizan igual sin `helm dep update` |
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
