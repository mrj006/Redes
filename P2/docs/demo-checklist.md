# Checklist de demostración con el profesor — Proyecto 2

Guía manual para correr en la cita de revisión. Cubre **todo** lo que el
enunciado pide y la rúbrica evalúa. Cada prueba indica:

- **Qué:** qué se está demostrando.
- **Cómo:** el comando o pasos exactos.
- **Esperado:** la salida que confirma que pasa.

> Reglas de nota 0 del enunciado (verificar primero): **sin automatización
> Helm/Docker → 0**, **sin pruebas unitarias → 0**, **sin documentación → 0**.
> Las secciones 1 y 2 cubren estos tres puntos.

## Mapa rúbrica → secciones

| Rubro | Valor | Secciones |
|---|---|---|
| Documentación | 15% | este doc + `documentacion.md` + `e2e-runbook.md` |
| DNS Interceptor | 10% | §3 |
| Zonal Cache | 50% | §4 (auth, 4 orígenes, SSL, 5 algoritmos, cuota) |
| RestAPI Node.js / UI | 20% | §5 (Node API) + §7 (UI) |
| Rest API Java / Apache | 5% | §6 |
| Automatización (gate) | nota 0 | §1 |
| Pruebas unitarias (gate) | nota 0 | §2 |

---

## 0. Pre-vuelo

**Qué:** confirmar herramientas en la máquina donde el profesor decida probar.

**Cómo:**
```bash
for t in docker cargo node kubectl helm kind openssl dig nslookup curl; do
  printf "%-10s " "$t"; command -v "$t" >/dev/null && echo OK || echo FALTA
done
```
**Esperado:** todas `OK` (o al menos las del medio que se vaya a usar).

---

## 1. Automatización con Helm (GATE — nota 0 si falla)

**Qué:** todo el sistema se levanta automatizado con un solo comando Helm.

**Cómo:**
```bash
kind create cluster --name redes-p2
cd P2/redes-p2
helm install redes-p2 .
kubectl get pods
```
**Esperado:** 4 pods en `Running`: `apache-httpd`, `dns-interceptor`,
`simple-api`, `zonal-cache`. Ningún valor quemado: las env vars salen del
`values.yaml` del umbrella.

> Las imágenes son **públicas** en Docker Hub (`raulsanabria/redes-p2-*:1.0.0`)
> y Apache usa `httpd:alpine`. `helm install` las baja del registry: **no hay
> que construir nada** ni `kind load`. Corre tal cual en cualquier máquina con
> un clúster y `helm`.

**Qué:** confirmar que el render del chart es válido (sin instalar).
**Cómo:**
```bash
helm lint .
helm template redes-p2 . | grep -E "^kind:" | sort | uniq -c
```
**Esperado:** `1 chart(s) linted, 0 chart(s) failed`; 4 `Deployment` + 4 `Service`.

**Qué:** ver servicios e IPs expuestas.
**Cómo:** `kubectl get svc`
**Esperado:** un Service por componente con su IP/LoadBalancer.

> Nota: `helm dep update` falla por un desajuste nombre-directorio en dos
> subcharts (`apache`/`apache-httpd`, `dns_interceptor`/`dns-interceptor`). No
> es necesario para instalar: `helm install .` renderiza igual porque los
> subcharts son locales. Si el profesor lo pide, se corrige renombrando los
> directorios para que coincidan con el dep del `Chart.yaml`.

### 1.1 Ver qué pasa por detrás (logs en vivo)

**Qué:** seguir los logs de cada componente durante la demo para ver el
comportamiento interno (resolución DNS, HIT/MISS del cache, auth, eviction).

**Cómo:** abrir una terminal por componente y dejar el `-f` corriendo:
```bash
kubectl logs -f -l app=dns-interceptor    # interceptor: Responded locally / Forwarded
kubectl logs -f -l app=zonal-cache        # cache: handle, origin fetch, HIT/MISS, evict
kubectl logs -f -l app=simple-api         # Java REST API (Spring Boot)
kubectl logs -f -l app=apache-httpd       # Apache
```
**Esperado (líneas clave que vas a ver al correr las pruebas):**
- DNS: `Query: apache.local., type: A. Responded locally.` / `Forwarded ...`
- Cache: `handle <dom> <path>` → `origin fetch <url>` → `200 — served N bytes from origin` (MISS) o `served N bytes from disk HIT` (HIT)
- Cache auth: `401 — auth rejected` / `302 — redirect to login`

> Tip para la cita: poné la terminal de logs del Zonal Cache y la del DNS
> visibles al lado de la de los `curl`/`nslookup`, así el profesor ve la
> causa-efecto en tiempo real.

---

## 2. Pruebas unitarias (GATE — nota 0 si faltan)

**Qué:** cada componente con lógica tiene pruebas unitarias que pasan.

**Cómo (Zonal Cache, Rust):**
```bash
cd P2/zonal_cache && cargo test -- --test-threads=1
```
**Esperado:** `test result: ok. 137 passed; 0 failed`.

**Cómo (Node API, Jest):**
```bash
cd P2/api-nodejs && npm install && npm test
```
**Esperado:** `Test Suites: 15 passed`, `Tests: 117 passed`.

**Cómo (DNS Interceptor, compila + pruebas de integración):**
```bash
cd P2/dns_interceptor && cargo check
```
**Esperado:** `Finished`. (El módulo de red se valida por integración en §3.)

**Qué:** mostrar las pruebas de los 5 algoritmos de reemplazo (parte clave del 50%).
**Cómo:**
```bash
cd P2/zonal_cache && cargo test policy -- --test-threads=1
```
**Esperado:** tests verdes de `lru`, `lfu`, `fifo`, `mru`, `random` y del
dispatch por nombre de política.

---

## 3. DNS Interceptor (10%)

El interceptor escucha UDP. En kind los `LoadBalancer` quedan `<pending>`, así
que se llega por **NodePort** (UDP) + la **IP del nodo kind**, no por el puerto
8053 del contenedor.

**Qué:** obtener IP del nodo y el NodePort del DNS (sustituir en los comandos).
**Cómo:**
```bash
NODE=$(docker inspect -f '{{range.NetworkSettings.Networks}}{{.IPAddress}}{{end}}' redes-p2-control-plane)
DNSPORT=$(kubectl get svc dns-interceptor -o jsonpath='{.spec.ports[0].nodePort}')
echo "$NODE  $DNSPORT"     # ej. 172.18.0.2  30436
```
**Esperado:** una IP (ej. `172.18.0.2`) y un puerto (ej. `30436`).

> El enunciado (§6) recomienda **nslookup** para interactuar con el DNS
> Interceptor, así que es la herramienta principal acá. `dig` se incluye como
> alternativa (útil para tipos puntuales como TXT con `+short`).

**Qué:** consulta de un dominio gestionado → responde con la IP del caché por
geolocalización (no reenvía).
**Cómo (nslookup, recomendado):**
```bash
nslookup -port=$DNSPORT apache.local $NODE
nslookup -port=$DNSPORT wiki-test.local $NODE
```
**Esperado:** `Address: 172.18.0.2` (la IP del caché de la `geo_zone` del país
asignado/cercano), sin timeouts. Log del pod: `Responded locally.`
**Alternativa (dig):** `dig -p $DNSPORT @$NODE apache.local A +short` → `172.18.0.2`.

**Qué:** consulta NO gestionada → reenvía al DNS externo (RFC: paquete válido).
**Cómo (nslookup):**
```bash
nslookup -port=$DNSPORT google.com $NODE
```
**Esperado:** IPs reales de Google (vía 8.8.8.8).
**Alternativa (dig):** `dig -p $DNSPORT @$NODE google.com A +short`. Log: `Forwarded ...`.

**Qué:** consulta de otro tipo (MX) → reenvío (demuestra el parseo del header
y que reenvía cualquier tipo distinto de A/AAAA).
**Cómo:**
```bash
nslookup -type=MX -port=$DNSPORT google.com $NODE
# o: dig -p $DNSPORT @$NODE google.com MX +short
```
**Esperado:** los MX reales de Google reenviados del externo.

> Nota (limitación conocida): el interceptor escucha **solo UDP**. Una
> respuesta que supere 512 bytes (ej. `TXT` de `google.com`) llega con el bit
> TC (truncated) y el cliente reintenta en **TCP**, que el interceptor no
> sirve → `connection refused`. Para la demo usar tipos con respuesta chica
> (`A`, `AAAA`, `MX`, `NS`). El requisito de servidor **TCP** del enunciado lo
> cumple el Zonal Cache (HTTP sobre TCP en Rust); el DNS Interceptor es el
> servidor **UDP**.

**Qué:** ver la decisión del interceptor en los logs.
**Cómo:** `kubectl logs -l app=dns-interceptor --tail=20`
**Esperado:** `Responded locally.` para gestionados, `Forwarded ...` para el resto.

> Geolocalización: el interceptor llama `GET /api/exists?name=<dominio>` (mapa
> país→IP) y `GET /api/ip2country?ip=<cliente>` (país del cliente), y elige el
> caché por distancia geográfica (haversine). Requiere `geo_zones` con
> `cache_url` que resuelvan a IPs.
>
> **Geo-routing multi-zona (cliente país X → caché X):** con una sola
> `geo_zone` todos los gestionados devuelven el mismo caché. Para demostrar el
> ruteo por país sin clientes en varios países, se fuerza el país de la IP de
> prueba con un override en `ip2city` (el `geoService` lo lee antes que el
> MMDB). Ver §3.1.

### 3.1 Demostrar geo-routing multi-zona (override ip2city)

El interceptor enruta por el **país de la IP origen** del cliente. En kind esa
IP viene SNAT-eada a la gateway de la red de pods (`10.244.0.1`), así que todos
los `dig`/`nslookup` se ven desde la misma IP. Para demostrar "cliente país X →
caché X" sin clientes en varios países, se fuerza el país de esa IP con un
override en `ip2city` (el `geoService` lo lee antes que el MMDB) — igual que en
el P1.

**Paso 0 — descubrir el src IP que ve el interceptor:**
```bash
nslookup -port=$DNSPORT apache.local $NODE >/dev/null
kubectl logs -l app=dns-interceptor --tail=5 | grep "from client"
# ej: Query: apache.local. ... from client 10.244.0.1 -> cache 172.18.0.2
SRC=10.244.0.1     # usar el IP que aparezca
```

**Paso 1 — login + 2 zonas con caché distinto por país:**
```bash
API=https://p2-api-nodejs.vercel.app
JWT=$(curl -sS -X POST $API/api/auth/login -H "Content-Type: application/json" \
  -d '{"username":"demo","password":"DemoRedes2026!"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
curl -sS -X POST $API/api/geo/zones -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" \
  -d '{"country_code":"CR","country_name":"Costa Rica","cache_url":"http://172.18.0.2:31859","algorithm":"LRU"}'
curl -sS -X POST $API/api/geo/zones -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" \
  -d '{"country_code":"US","country_name":"United States","cache_url":"http://10.0.0.99:8080","algorithm":"LRU"}'
curl -sS $API/api/exists?name=apache.local      # → {"CR":"172.18.0.2","US":"10.0.0.99"}
```

**Paso 2 — flip del país del cliente y ver que cambia el caché:**
```bash
# cliente como CR
curl -sS -X POST $API/api/ip2city -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" \
  -d "{\"ip\":\"$SRC\",\"country\":\"Costa Rica\",\"code\":\"CR\"}"
dig -p $DNSPORT @$NODE apache.local A +short        # → 172.18.0.2 (caché CR)
# cliente como US
curl -sS -X POST $API/api/ip2city -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" \
  -d "{\"ip\":\"$SRC\",\"country\":\"United States\",\"code\":\"US\"}"
dig -p $DNSPORT @$NODE apache.local A +short        # → 10.0.0.99 (caché US)
```
**Esperado (verificado):** el record A cambia de `172.18.0.2` (caché CR) a
`10.0.0.99` (caché US) al cambiar el país de la IP — demuestra el geo-routing.
El log del interceptor lo confirma: `from client <SRC> -> cache <ip>`.

---

## 4. Zonal Cache (50%)

Es el componente de mayor peso. Demostrar **auth dual, los 4 orígenes, SSL
termination, MISS/HIT, cuota por dominio y los 5 algoritmos**.

**Setup (kind):** los `LoadBalancer` quedan `<pending>`, así que se expone el
caché con `kubectl port-forward` (TCP). Dejar esto corriendo en otra terminal:
```bash
kubectl port-forward svc/zonal-cache 18080:8080 18443:8443
```
Variables de la demo (datos ya cargados en Firestore):
```bash
KEY=sk_wiki-test-_f42b4edd478440da95fb7bcc3e4f0931   # autorizada para los 4 dominios
# dominios: apache.local  java.local  wiki-test.local  wikitest
```

### 4.1 Autenticación por API key

**Qué:** petición con `x-api-key` válida → autenticada.
**Cómo:**
```bash
curl -sS -H "Host: apache.local" -H "x-api-key: $KEY" \
  -w "\n[%{http_code}]\n" http://localhost:18080/
```
**Esperado:** `200` + contenido del origen.

**Qué:** API key inválida → rechazo.
**Cómo:**
```bash
curl -sS -H "Host: apache.local" -H "x-api-key: sk_invalida" \
  -o /dev/null -w "[%{http_code}]\n" http://localhost:18080/
```
**Esperado:** `401`.

### 4.2 Autenticación usuario/contraseña + verificación de sesión

**Qué:** sin credenciales en una URL que acepta user/pass → redirige al login del UI.
**Cómo:**
```bash
curl -sS -H "Host: apache.local" -o /dev/null \
  -w "[%{http_code} -> %{redirect_url}]\n" http://localhost:18080/
```
**Esperado:** `302` → URL del login del UI.

**Qué:** login → token de sesión → petición autenticada; token inválido → 302.
Usuario de demo: `demo` / `DemoRedes2026!` (acceso a los 4 dominios).
**Cómo:**
```bash
# 1. obtener token de sesión
TOK=$(curl -sS -X POST https://p2-api-nodejs.vercel.app/api/cache/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"demo","password":"DemoRedes2026!","domain_id":"apache-local"}' \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
# 2. usar el token en el caché
curl -sS -H "Host: apache.local" -H "Authorization: Bearer $TOK" \
  -w "\n[%{http_code}]\n" http://localhost:18080/
# 3. token inválido -> redirect
curl -sS -H "Host: apache.local" -H "Authorization: Bearer fake.token" \
  -o /dev/null -w "[%{http_code} -> %{redirect_url}]\n" http://localhost:18080/
```
**Esperado:** paso 1 devuelve `{token, expires_at}`; paso 2 `200`; paso 3 `302`.
La sesión se valida contra el Node API en cada petición (logout/expiración →
`302` re-login).

### 4.3 Los 4 orígenes (requisito explícito del enunciado)

**Qué:** el caché sirve los cuatro tipos de origen. Cada uno: `200` en MISS
(fetch del origen) y `200` más rápido en HIT (desde disco).

**Cómo:**
```bash
# 1. REST API Java (interno) — pattern http://simple-api:8080/*
curl -sS -H "Host: java.local"      -H "x-api-key: $KEY" http://localhost:18080/api/resource
# 2. Apache (interno) — pattern http://apache-httpd:8081/*
curl -sS -H "Host: apache.local"    -H "x-api-key: $KEY" http://localhost:18080/
# 3. HTTP externo — pattern http://example.com/*
curl -sS -H "Host: wiki-test.local" -H "x-api-key: $KEY" http://localhost:18080/
# 4. HTTPS externo — pattern https://example.com/* (fetch por TLS del lado origen)
curl -sS -k -H "Host: wikitest"     -H "x-api-key: $KEY" https://localhost:18443/
```
**Esperado:**
1. JSON `{... "message":"Resource retrieved successfully" ...}`
2. HTML `Hello from apache-httpd!`
3. HTML `Example Domain`
4. HTML `Example Domain` (origen HTTPS)

Repetir cada uno → segundo intento más rápido (`served ... from disk HIT` en logs).

### 4.4 SSL termination

**Qué:** el caché termina TLS del lado cliente (HTTPS al puerto 8443).
**Cómo:**
```bash
curl -sS -k -H "Host: apache.local" -H "x-api-key: $KEY" \
  -o /dev/null -w "[%{http_code}]\n" https://localhost:18443/
```
**Esperado:** `200` (handshake TLS contra el cert self-signed del caché; `-k`
acepta el cert). El caso 4 de §4.3 ya combina SSL termination (cliente→caché
HTTPS) con origen HTTPS.

### 4.5 Cuota por dominio + eviction (los 5 algoritmos)

**Evidencia primaria (determinística):** las 5 políticas están cubiertas por
pruebas unitarias — correr y mostrar:
```bash
cd P2/zonal_cache && cargo test policy -- --test-threads=1
```
**Esperado:** verde para `lru`, `lfu`, `fifo`, `mru`, `random` + el dispatch por
nombre. Cada test verifica que la víctima de eviction es la correcta según la
política.

**Demo live (opcional):** requiere un origen que sirva **varios recursos
distintos y de tamaño** (los orígenes de prueba actuales sirven un solo
recurso, así que no llenan el bucket). Con un origen así (ej. un Apache con
varios archivos, o `https://httpbin.org/bytes/N`):
1. Crear una regla de URL con `max_size_mb` pequeño (ej. 1) y una política.
2. Pedir varios recursos distintos hasta superar la cuota:
   ```bash
   for p in 1 2 3 4 5 6; do
     curl -sS -H "Host: <dominio>" -H "x-api-key: $KEY" \
       http://localhost:18080/bytes/300000 > /dev/null
   done
   kubectl logs -l app=zonal-cache | grep -iE "evict|bucket"
   ```
**Esperado:** logs de eviction; la víctima coincide con la política. Cambiar la
política de la regla y repetir para mostrar las 5.

**Qué:** TTL — una entrada expirada se trata como MISS.
**Cómo:** con una regla `ttl_secs` bajo (ej. 10), pedir, esperar > TTL, volver a pedir.
**Esperado:** primer pedido HIT; tras el TTL, el log muestra MISS y re-fetch.

---

## 5. REST API Node.js (parte del 20%) + mecanismo de seguridad

**Qué:** geolocalización IP→país (público).
**Cómo:** `curl -sS https://p2-api-nodejs.vercel.app/api/geo/8.8.8.8`
**Esperado:** `{"ip":"8.8.8.8","country":"United States","code":"US"}`.

**Qué:** mecanismo de seguridad del API (autenticación/autorización). El API
exige **JWT de UI** para las rutas de administración y **api-key / JWT de caché**
para las rutas que consumen los cachés.
**Cómo:**
```bash
# sin token -> 401
curl -sS -o /dev/null -w "[%{http_code}]\n" https://p2-api-nodejs.vercel.app/api/domains
# login -> token
curl -sS -X POST https://p2-api-nodejs.vercel.app/api/auth/login \
  -H "Content-Type: application/json" -d '{"username":"<u>","password":"<p>"}'
# con token -> 200
curl -sS -o /dev/null -w "[%{http_code}]\n" \
  -H "Authorization: Bearer <JWT>" https://p2-api-nodejs.vercel.app/api/domains
```
**Esperado:** sin token `401`; login devuelve `{token}`; con token `200`.

**Qué:** config que consume el caché (lo que prueba la integración caché↔API).
**Cómo:**
```bash
curl -sS -H "x-api-key: <KEY>" \
  https://p2-api-nodejs.vercel.app/api/cache/domains/<domain_id>/config
```
**Esperado:** JSON con `urls[]` (pattern, ttl_secs, policy, extensions,
max_size_mb, auth).

---

## 6. REST API Java (4 verbos) + Apache (parte del 5%)

**Setup (kind):** exponer ambos con port-forward (en otra terminal):
```bash
kubectl port-forward svc/simple-api 18082:8080 &
kubectl port-forward svc/apache-httpd 18081:8081 &
```

**Qué:** el API Java implementa GET/POST/PUT/DELETE.
**Cómo:**
```bash
curl -sS -X GET    http://localhost:18082/api/resource
curl -sS -X POST   http://localhost:18082/api/resource -w " [%{http_code}]\n"
curl -sS -X PUT    http://localhost:18082/api/resource
curl -sS -X DELETE http://localhost:18082/api/resource
```
**Esperado:** cada uno devuelve JSON con su `method` y mensaje; POST responde `201`.

**Qué:** Apache sirve una página HTML.
**Cómo:** `curl -sS http://localhost:18081/`
**Esperado:** HTML `Hello from apache-httpd!`.

---

## 7. UI (parte del 20%) — pasos manuales en el navegador

URL del UI en Vercel. Cada paso: acción → resultado esperado.

| # | Qué | Cómo | Esperado |
|---|---|---|---|
| 1 | Registro de cuenta | Ir a `/register`, crear usuario | Cuenta creada, redirige a login |
| 2 | Login | `/login` con credenciales | Entra al dashboard |
| 3 | Registrar dominio + verificación TXT | Dominios → Agregar → copiar TXT → verificar | Dominio creado; al verificar pasa a `verified` |
| 4 | Admin de URLs con wildcards | Entrar al dominio → Agregar URL con patrón `*` | Regla creada con wildcard |
| 5 | Config por URL: tamaño, tipos, TTL, política | En la regla: `max_size_mb`, extensiones, `ttl_secs`, política | Se guardan los 5 campos |
| 6 | Auth por URL (apikey / user-pass) | En la regla, elegir métodos de auth | Se guarda el arreglo `auth` |
| 7 | CRUD de usuarios | Usuarios → crear/editar/eliminar | Cambios reflejados |
| 8 | CRUD de API keys | API Keys → crear (muestra el valor una vez) / eliminar | Key creada; valor visible solo al crear |
| 9 | Formulario de auth para los cachés | El que usan los cachés para user/pass | Formulario funcional |
| 10 | Logout | Cerrar sesión | Sale; rutas protegidas piden login |
| 11 | Geo zones (país → caché) | Geo → crear zona país + `cache_url` | Zona creada; afecta a `/api/exists` y al DNS |

> El UI fue construido con React + Vite + Tailwind con apoyo de IA generativa
> (requisito del enunciado), desplegado en Vercel con auto-deploy desde GitHub.

---

## 8. Cierre

**Qué:** demostrar que nada está quemado: toda config viene de env vars (Helm
`values.yaml`, Vercel env, `.env` de los binarios Rust).
**Cómo:** mostrar `P2/redes-p2/values.yaml` y los `.env.example` de cada componente.
**Esperado:** ningún host, key, puerto o URL hardcodeado en el código.

**Limpieza del clúster:**
```bash
helm uninstall redes-p2
kind delete cluster --name redes-p2
```

---

## Apéndice: checklist rápido para la cita

- [ ] §1 `helm install` → 4 pods Running
- [ ] §2 `cargo test` (137) + `npm test` (117) + `cargo check` DNS
- [ ] §2 tests de los 5 algoritmos verdes
- [ ] §3 DNS: dominio gestionado resuelve a caché; no gestionado reenvía
- [ ] §4.1 api-key válida 200 / inválida 401
- [ ] §4.2 user/pass: login → 200; logout → 302
- [ ] §4.3 los 4 orígenes (Java, Apache, HTTP ext, HTTPS ext) MISS+HIT
- [ ] §4.4 SSL termination en 8443
- [ ] §4.5 eviction según política + TTL
- [ ] §5 Node API: 401 sin token / 200 con token; geo; config
- [ ] §6 Java 4 verbos; Apache HTML
- [ ] §7 UI: registro, TXT, URLs (wildcard/size/tipos/TTL/política/auth), users, keys, logout, geo
- [ ] §8 sin valores quemados
