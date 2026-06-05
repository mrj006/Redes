# Runbook de pruebas end-to-end — Proyecto 2

Guía reproducible, comando por comando, para validar cada componente del
sistema. Pensada para correrse de arriba hacia abajo. Cada bloque indica el
comando exacto y la **salida esperada**.

> Rama: `test/integracion-p2` (ensambla todos los componentes en un solo árbol).
> Para la entrega real, los componentes viven en sus ramas canónicas (ver
> `documentacion.md` §3) y se integran a `main`.

## Índice

1. [Prerrequisitos](#1-prerrequisitos)
2. [Pruebas unitarias por componente](#2-pruebas-unitarias-por-componente)
3. [E2E local del Zonal Cache](#3-e2e-local-del-zonal-cache)
4. [Node API en vivo (geo + config + DNS compat)](#4-node-api-en-vivo)
5. [DNS Interceptor](#5-dns-interceptor)
6. [Despliegue completo en Kubernetes (kind)](#6-despliegue-completo-en-kubernetes-kind)
7. [Checklist final de los 4 orígenes](#7-checklist-final-de-los-4-orígenes)

---

## 1. Prerrequisitos

| Herramienta | Verificar con | Mínimo |
|---|---|---|
| Docker | `docker --version` | 20+ |
| Rust + Cargo | `cargo --version` | 1.85+ |
| Node + npm | `node --version` | 20+ |
| kubectl | `kubectl version --client` | 1.28+ |
| helm | `helm version --short` | 3.x |
| kind | `kind --version` | 0.20+ |
| openssl | `openssl version` | cualquiera |

```bash
for t in docker cargo node kubectl helm kind openssl; do
  printf "%-10s " "$t"; command -v "$t" >/dev/null && echo OK || echo FALTA
done
```

Datos de prueba ya cargados en Firestore (vía el Node API):

| Dominio (name) | domain_id | Patrón de URL (origen) | API key |
|---|---|---|---|
| `wiki-test.local` | `wiki-test-local` | `http://example.com/*` (HTTP externo) | `sk_wiki-test-_69318ef23fd04a2f946cacdb044ff849` |
| `wikitest` | `wikitest` | `https://httpbin.org/*` (HTTPS externo) | `sk_wikitest_feecdfce81214afca3f079c43d5fda53` |

> Las dos reglas usan `auth: ["apikey", "user-pass"]`, `policy: LRU`, `max_size_mb: 30`.

---

## 2. Pruebas unitarias por componente

### 2.1 Zonal Cache (Rust) — 137 tests

```bash
cd P2/zonal_cache
cargo test -- --test-threads=1
```
Esperado: `test result: ok. 137 passed; 0 failed`.

> Se corre single-threaded porque algunos tests de variables de entorno
> comparten estado de proceso y flaquean en paralelo.

### 2.2 Node API (Node.js) — 117 tests

```bash
cd P2/api-nodejs
npm install        # solo la primera vez
npm test
```
Esperado: `Test Suites: 15 passed, 15 total` y `Tests: 117 passed, 117 total`.

### 2.3 DNS Interceptor (Rust) — compila

```bash
cd P2/dns_interceptor
cargo check
```
Esperado: `Finished ... target(s)`. (Las pruebas del módulo son de
integración por su naturaleza de red UDP; ver sección 5.)

### 2.4 Java simple-api — build

```bash
cd P2/simple_api
docker build -t raulsanabria/redes-p2-simple-api:1.0.0 .
```
Esperado: build exitoso (Maven empaqueta dentro de la imagen; no requiere
Java/Maven local).

---

## 3. E2E local del Zonal Cache

Valida el componente del 50%: proxy + caché en disco + auth dual + TLS,
contra el Node API en vivo y orígenes externos reales. No requiere clúster.

### 3.1 Preparar entorno

```bash
cd P2/zonal_cache

# Variables: apunta al Node API en vivo y al dominio wiki-test-local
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

# Certificado TLS self-signed para SSL termination
mkdir -p certs cache-data
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout certs/tls.key -out certs/tls.crt -subj "/CN=zonal-cache"
chmod 600 certs/tls.key
```

### 3.2 Arrancar el caché

```bash
rm -rf cache-data && mkdir -p cache-data
cargo run
```
Esperado en logs:
```
I  Environment variables loaded successfully.
I  zonal_cache listening on http://0.0.0.0:8080 and https://0.0.0.0:8443 (zone: 'CR')
```
Dejar corriendo. Abrir otra terminal para los curls.

### 3.3 MISS → fetch del origen (HTTP, example.com)

```bash
KEY="sk_wiki-test-_69318ef23fd04a2f946cacdb044ff849"
curl -sS -H "Host: wiki-test.local" -H "x-api-key: $KEY" \
  -w "\n[HTTP %{http_code} | %{time_total}s]\n" http://localhost:8080/
```
Esperado: HTML de "Example Domain", `HTTP 200`, ~1s. Log: `origin fetch http://example.com/` → `200 — served ... bytes from origin`.

### 3.4 HIT → servido desde disco

```bash
curl -sS -H "Host: wiki-test.local" -H "x-api-key: $KEY" \
  -w "\n[HTTP %{http_code} | %{time_total}s]\n" http://localhost:8080/
```
Esperado: mismo HTML, `HTTP 200`, ~0.2s (mucho más rápido). Log: `served ... from disk HIT`. En disco: `cache-data/wiki-test-local/<hash>.body` + `.meta`.

### 3.5 Sin credenciales → 302 al login

```bash
curl -sS -H "Host: wiki-test.local" -o /dev/null \
  -w "[HTTP %{http_code} | redirect: %{redirect_url}]\n" http://localhost:8080/
```
Esperado: `HTTP 302`, `redirect: https://ui.example.com/login`.

### 3.6 API key inválida → 401

```bash
curl -sS -H "Host: wiki-test.local" -H "x-api-key: sk_bogus" \
  -o /dev/null -w "[HTTP %{http_code}]\n" http://localhost:8080/
```
Esperado: `HTTP 401`.

### 3.7 HTTPS / SSL termination → 200

```bash
curl -sS -k -H "Host: wiki-test.local" -H "x-api-key: $KEY" \
  -o /dev/null -w "[HTTP %{http_code}]\n" https://localhost:8443/
```
Esperado: `HTTP 200` (TLS terminado por el caché con el cert self-signed).

### 3.8 Origen HTTPS (httpbin.org, dominio wikitest)

Reapuntar el `NODE_API_KEY` del caché al dominio `wikitest` (el caché
autentica al Node API con su propia key, que debe estar autorizada para el
dominio servido):

```bash
# detener el caché (Ctrl+C), luego:
sed -i 's#^NODE_API_KEY=.*#NODE_API_KEY=sk_wikitest_feecdfce81214afca3f079c43d5fda53#' .env
rm -rf cache-data && mkdir -p cache-data
cargo run
```
En otra terminal:
```bash
KEY="sk_wikitest_feecdfce81214afca3f079c43d5fda53"
# MISS: el caché hace fetch a https://httpbin.org/ por TLS
curl -sS -H "Host: wikitest" -H "x-api-key: $KEY" \
  -w "\n[HTTP %{http_code} | %{time_total}s]\n" http://localhost:8080/
# HIT
curl -sS -H "Host: wikitest" -H "x-api-key: $KEY" \
  -w "\n[HTTP %{http_code} | %{time_total}s]\n" http://localhost:8080/
```
Esperado: HTML de httpbin.org, `HTTP 200` (~2s MISS, ~0.2s HIT).

> Nota de diseño: el `NODE_API_KEY` del caché debe estar autorizado para
> todos los dominios que sirve (la config se pide con esa key, no con la del
> cliente). Una key por-dominio solo sirve un dominio.

---

## 4. Node API en vivo

URL de producción: `https://p2-api-nodejs.vercel.app`.

### 4.1 Geolocalización IP → país (público)

```bash
curl -sS https://p2-api-nodejs.vercel.app/api/geo/8.8.8.8
```
Esperado: `{"ip":"8.8.8.8","country":"United States","code":"US"}`.

### 4.2 Config de dominio (lo que consume el Zonal Cache)

```bash
KEY="sk_wiki-test-_69318ef23fd04a2f946cacdb044ff849"
curl -sS -H "x-api-key: $KEY" \
  https://p2-api-nodejs.vercel.app/api/cache/domains/wiki-test-local/config
```
Esperado: JSON con `domain_id`, `name`, `urls[]` (pattern, ttl_secs, policy,
extensions, max_size_mb, auth).

### 4.3 Alias para el DNS Interceptor

```bash
# IP → país (forma que lee el DNS: { response: <código> })
curl -sS "https://p2-api-nodejs.vercel.app/api/ip2country?ip=8.8.8.8"
# esperado: {"response":"US"}

# dominio → mapa país→IP de cache (vacío si no está registrado)
curl -sS "https://p2-api-nodejs.vercel.app/api/exists?name=wiki-test.local"
# esperado: {} o { "<país>": "<ip>", ... } según geo_zones

# dominio no registrado → {}
curl -sS "https://p2-api-nodejs.vercel.app/api/exists?name=no-such.local"
# esperado: {}
```

---

## 5. DNS Interceptor

Resuelve dominios gestionados devolviendo la IP del caché más cercano por
geolocalización; reenvía lo demás al DNS externo.

### 5.1 Preparar entorno (local)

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
Esperado: `I  DNS interceptor listening on port 8053`.

### 5.2 Consulta de dominio gestionado

```bash
# requiere geo_zones poblado con IPs de cache para que devuelva un record A
dig -p 8053 @127.0.0.1 wiki-test.local A +short
nslookup -port=8053 wiki-test.local 127.0.0.1
```
Esperado: una IP de cache (la del país más cercano al cliente). Log del
interceptor: `Responded locally.`

### 5.3 Consulta no gestionada → reenvío al DNS externo

```bash
dig -p 8053 @127.0.0.1 google.com A +short
```
Esperado: respuesta real de Google vía 8.8.8.8. Log: `Forwarded ...`.

> Si `geo_zones` no tiene IPs (o tiene hostnames), `/api/exists` devuelve `{}`
> y el interceptor reenvía al externo. Para la demo, cargar en `geo_zones`
> `cache_url` con IPs (ej. `http://<IP-del-LB>:8080`).

### 5.4 Resultado verificado (e2e en vivo contra el Node API en producción)

Con una `geo_zone` `CR` → `cache_url: http://127.0.0.1:8080` cargada:

```
dig -p 8053 @127.0.0.1 wiki-test.local A +short   →  127.0.0.1   (Responded locally)
dig -p 8053 @127.0.0.1 google.com A +short        →  142.251.x.x (forward a 8.8.8.8)
dig -p 8053 @127.0.0.1 cloudflare.com A +short    →  104.16.x.x  (forward a 8.8.8.8)
```

Cadena probada: `nslookup → DNS Interceptor → GET /api/exists ({"CR":"127.0.0.1"})
+ GET /api/ip2country → record A → 127.0.0.1`.

> **Fix aplicado al forward (canónico para `p2-dns`):** `forward_dns_request`
> ataba el socket de salida a `127.0.0.1:0`, que no alcanza un resolver
> externo (el reenvío a 8.8.8.8 quedaba colgado). Corrección segura:
> ```rust
> let socket = UdpSocket::bind("0.0.0.0:0").await?;  // interfaz de egreso real
> socket.connect(remote_dns).await?;                 // el kernel filtra por peer
> socket.send(&data).await?;                          // (anti-spoofing de respuestas)
> let amt = socket.recv(&mut buf).await?;
> ```
> El `connect()` restringe los datagramas recibidos al resolver, bloqueando
> respuestas DNS spoofeadas de otras fuentes.

---

## 6. Despliegue completo en Kubernetes (kind)

Valida el sistema entero, incluidos los orígenes cluster-internos (Java +
Apache) que no se alcanzan desde la laptop.

### 6.1 Build + push de las 3 imágenes

```bash
# Zonal Cache
cd P2/zonal_cache
docker build -t raulsanabria/redes-p2-zonal-cache:1.0.0 . && docker push raulsanabria/redes-p2-zonal-cache:1.0.0
# DNS Interceptor
cd ../dns_interceptor
docker build -t raulsanabria/redes-p2-dns-interceptor:1.0.0 . && docker push raulsanabria/redes-p2-dns-interceptor:1.0.0
# Java simple-api
cd ../simple_api
docker build -t raulsanabria/redes-p2-simple-api:1.0.0 . && docker push raulsanabria/redes-p2-simple-api:1.0.0
```
(Apache usa la imagen pública `httpd:alpine`, no requiere build.)

### 6.2 Crear clúster e instalar el chart

```bash
kind create cluster --name redes-p2
cd P2/redes-p2
helm install redes-p2 .
```
> Nota: `helm dep update` falla por un desajuste nombre-dir en dos subcharts
> (`apache`/`apache-httpd`, `dns_interceptor`/`dns-interceptor`). No es
> necesario: `helm install .` renderiza igual porque los subcharts son locales.

### 6.3 Verificar pods y servicios

```bash
kubectl get pods            # 4 pods Running: apache-httpd, dns-interceptor, simple-api, zonal-cache
kubectl get svc             # IPs/LoadBalancer de cada servicio
kubectl logs -l app=zonal-cache --tail=20
kubectl logs -l app=dns-interceptor --tail=20
```

### 6.4 Probar los 4 orígenes a través del caché

```bash
ZC=<IP-del-Service-zonal-cache>
KEY=<api-key-de-un-dominio>

# 1. Java REST API (cluster-interno) — dominio cuyo pattern apunta a http://simple-api:8080/*
curl -sS -H "Host: <dominio-java>" -H "x-api-key: $KEY" http://$ZC:8080/api/resource

# 2. Apache (cluster-interno) — pattern http://apache-httpd:80/*
curl -sS -H "Host: <dominio-apache>" -H "x-api-key: $KEY" http://$ZC:8080/index.html

# 3. HTTP externo — pattern http://example.com/*
curl -sS -H "Host: wiki-test.local" -H "x-api-key: $KEY" http://$ZC:8080/

# 4. HTTPS externo — pattern https://httpbin.org/*
curl -sS -H "Host: wikitest" -H "x-api-key: $KEY" http://$ZC:8080/
```
Cada uno: `200` en MISS (fetch del origen) y `200` más rápido en el segundo
intento (HIT de disco).

### 6.5 DNS en el clúster

```bash
DNS=<IP-del-Service-dns-interceptor>
nslookup -port=8053 wiki-test.local $DNS    # devuelve IP del caché por geo
dig -p 8053 @$DNS google.com A +short        # reenvía al externo
```

### 6.6 Limpieza

```bash
helm uninstall redes-p2
kind delete cluster --name redes-p2
```

---

## 7. Checklist final de los 4 orígenes

Los cuatro orígenes fueron validados a través del caché (MISS desde el origen +
HIT desde disco). Java y Apache se pueden probar sin clúster levantándolos como
contenedores Docker locales y apuntando una regla de URL a `http://localhost:<puerto>/*`
(ver §7.1); en el clúster se usan los hostnames internos (§6.4).

| # | Origen | Cómo se prueba | Estado |
|---|---|---|---|
| 1 | Java REST API (`/api/resource`) | §7.1 (contenedor local) o §6.4 (clúster) | ✅ validado |
| 2 | Apache (`It works!`) | §7.1 (contenedor local) o §6.4 (clúster) | ✅ validado |
| 3 | HTTP externo (example.com) | §3.3–3.4 (local) o §6.4 | ✅ validado |
| 4 | HTTPS externo (httpbin.org) | §3.8 (local) o §6.4 | ✅ validado |

Auth y caché validados local: api-key OK (200), key inválida (401), sin creds
(302), SSL termination (200 en 8443), HIT/MISS con persistencia en disco.

### 7.1 Java + Apache vía contenedores locales (sin clúster)

```bash
# 1. levantar los orígenes como contenedores
docker run -d -p 8081:80   --name e2e-apache httpd:alpine
docker build -t raulsanabria/redes-p2-simple-api:1.0.0 P2/simple_api
docker run -d -p 8082:8080 --name e2e-java raulsanabria/redes-p2-simple-api:1.0.0

# 2. crear (vía Node API, con un JWT de UI) dos dominios con reglas:
#    apache-e2e -> pattern http://localhost:8081/*  (extensions ["html"])
#    java-e2e   -> pattern http://localhost:8082/*  (extensions ["json"])
#    y una api key autorizada para ambos dominios.

# 3. correr el caché con NODE_API_KEY = esa api key (debe estar autorizada
#    para los dominios servidos), luego:
KEY=<api-key>
curl -sS -H "Host: apache-e2e" -H "x-api-key: $KEY" http://localhost:8080/            # It works!
curl -sS -H "Host: java-e2e"   -H "x-api-key: $KEY" http://localhost:8080/api/resource # JSON

# 4. limpieza: borrar dominios/keys de prueba y los contenedores
docker rm -f e2e-apache e2e-java
```

Resultado verificado: ambos devuelven `200` en MISS (fetch del contenedor) y
`200` más rápido en HIT (desde disco; el JSON de Java mantiene el mismo
`timestamp`, confirmando que se sirvió de caché y no se re-pidió).
