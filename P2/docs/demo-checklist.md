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

Levantar el interceptor (en clúster usa el Service; local usa el puerto 8053).
Variables apuntan al Node API en vivo (`/api/exists`, `/api/ip2country`).

**Qué:** consulta de un dominio gestionado → responde con la IP del caché más
cercano por geolocalización (no reenvía).
**Cómo:**
```bash
dig -p 8053 @<DNS_IP> wiki-test.local A +short
nslookup -port=8053 wiki-test.local <DNS_IP>
```
**Esperado:** una IP de caché (la del país asignado/cercano). Log del pod:
`Responded locally.`

**Qué:** consulta NO gestionada → reenvía al DNS externo (RFC: paquete válido).
**Cómo:**
```bash
dig -p 8053 @<DNS_IP> google.com A +short
```
**Esperado:** IPs reales de Google (vía 8.8.8.8). Log: `Forwarded ...`.

**Qué:** consulta de tipo no soportado → reenvío (demuestra el parseo del header).
**Cómo:**
```bash
dig -p 8053 @<DNS_IP> google.com TXT
```
**Esperado:** respuesta TXT real reenviada del externo.

> Geolocalización: el interceptor llama `GET /api/exists?name=<dominio>` (mapa
> país→IP) y `GET /api/ip2country?ip=<cliente>` (país del cliente), y elige el
> caché por distancia geográfica (haversine). Requiere `geo_zones` con
> `cache_url` que resuelvan a IPs.

---

## 4. Zonal Cache (50%)

Es el componente de mayor peso. Demostrar **auth dual, los 4 orígenes, SSL
termination, MISS/HIT, cuota por dominio y los 5 algoritmos**.

`<ZC>` = IP del Service del Zonal Cache (clúster) o `localhost` (local).

### 4.1 Autenticación por API key

**Qué:** petición con `x-api-key` válida → autenticada.
**Cómo:**
```bash
curl -sS -H "Host: <dominio>" -H "x-api-key: <KEY_VALIDA>" \
  -w "\n[%{http_code}]\n" http://<ZC>:8080/
```
**Esperado:** `200` + contenido del origen.

**Qué:** API key inválida → rechazo.
**Cómo:**
```bash
curl -sS -H "Host: <dominio>" -H "x-api-key: sk_invalida" \
  -o /dev/null -w "[%{http_code}]\n" http://<ZC>:8080/
```
**Esperado:** `401`.

### 4.2 Autenticación usuario/contraseña + verificación de sesión

**Qué:** sin credenciales en una URL que acepta user/pass → redirige al login del UI.
**Cómo:**
```bash
curl -sS -H "Host: <dominio>" -o /dev/null \
  -w "[%{http_code} -> %{redirect_url}]\n" http://<ZC>:8080/
```
**Esperado:** `302` → URL del login del UI.

**Qué:** login → token de sesión → petición autenticada; luego logout → la
misma sesión deja de servir (verificación de sesión en cada request).
**Cómo:**
```bash
# 1. obtener token de sesión
curl -sS -X POST https://p2-api-nodejs.vercel.app/api/cache/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"<user>","password":"<pass>","domain_id":"<domain_id>"}'
# 2. usar el token en el caché
curl -sS -H "Host: <dominio>" -H "Authorization: Bearer <token>" \
  -w "\n[%{http_code}]\n" http://<ZC>:8080/
```
**Esperado:** paso 1 devuelve `{token, expires_at}`; paso 2 devuelve `200`.
Tras logout/expiración el mismo token da `302` (re-login), demostrando que la
sesión se valida contra el Node API en cada petición.

### 4.3 Los 4 orígenes (requisito explícito del enunciado)

**Qué:** el caché sirve los cuatro tipos de origen. Cada uno: `200` en MISS
(fetch del origen) y `200` más rápido en HIT (desde disco).

**Cómo:**
```bash
KEY=<key-autorizada>
# 1. REST API Java (interno) — dominio con pattern http://simple-api:8080/*
curl -sS -H "Host: <dom-java>"   -H "x-api-key: $KEY" http://<ZC>:8080/api/resource
# 2. Apache (interno) — pattern http://apache-httpd:80/*
curl -sS -H "Host: <dom-apache>" -H "x-api-key: $KEY" http://<ZC>:8080/
# 3. HTTP externo — pattern http://example.com/*
curl -sS -H "Host: wiki-test.local" -H "x-api-key: $KEY" http://<ZC>:8080/
# 4. HTTPS externo — pattern https://httpbin.org/*
curl -sS -H "Host: wikitest" -H "x-api-key: $KEY" http://<ZC>:8080/
```
**Esperado:**
1. JSON `{... "message":"Resource retrieved successfully" ...}`
2. HTML `It works!`
3. HTML `Example Domain`
4. HTML de httpbin.org (fetch por TLS del lado origen)

Repetir cada uno → segundo intento más rápido (`served ... from disk HIT` en logs).

### 4.4 SSL termination

**Qué:** el caché termina TLS del lado cliente (HTTPS al puerto 8443).
**Cómo:**
```bash
curl -sS -k -H "Host: <dominio>" -H "x-api-key: $KEY" \
  -o /dev/null -w "[%{http_code}]\n" https://<ZC>:8443/
```
**Esperado:** `200` (handshake TLS contra el cert del caché).

### 4.5 Cuota por dominio + eviction (los 5 algoritmos)

**Qué:** cuando el bucket de una URL supera `max_size_mb`, evicta según su
política. Demostrar con una regla de cuota chica.

**Cómo:**
1. Configurar (en el UI) una regla de URL con `max_size_mb` pequeño (ej. 1 MB)
   y una política (`LRU`/`LFU`/`FIFO`/`MRU`/`Random`).
2. Pedir varios archivos distintos hasta superar la cuota:
   ```bash
   for p in a b c d e f; do
     curl -sS -H "Host: <dominio>" -H "x-api-key: $KEY" \
       http://<ZC>:8080/$p > /dev/null
   done
   kubectl logs -l app=zonal-cache | grep -iE "evict|bucket"
   ```
**Esperado:** logs de eviction; el archivo expulsado coincide con la política
configurada (p. ej. con `LRU`, el menos usado recientemente). Repetir cambiando
la política de la regla para mostrar las 5. Los 5 algoritmos también están
cubiertos por pruebas unitarias (§2).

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

**Qué:** el API Java implementa GET/POST/PUT/DELETE.
**Cómo (directo al Service o al contenedor):**
```bash
curl -sS -X GET    http://<JAVA>:8080/api/resource
curl -sS -X POST   http://<JAVA>:8080/api/resource -w " [%{http_code}]\n"
curl -sS -X PUT    http://<JAVA>:8080/api/resource
curl -sS -X DELETE http://<JAVA>:8080/api/resource
```
**Esperado:** cada uno devuelve JSON con su `method` y mensaje; POST responde `201`.

**Qué:** Apache sirve una página HTML.
**Cómo:** `curl -sS http://<APACHE>:8081/`  (o `:80` interno)
**Esperado:** HTML `It works!`.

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
