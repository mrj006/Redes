# DNS API + DNS Interceptor — Guía rápida para el equipo

---

## Setup inicial (una sola vez)

```bash
git clone git@github-marroquin:IsraelHerreraC/2026-01-IC7602.git
cd 2026-01-IC7602/P1
```

Las credenciales de Firebase ya están en el `.env` del repo, no hay que configurar nada.

---

## Levantar el DNS API

```bash
docker compose up --build dns-api
```

Verificar que está vivo:

```bash
curl http://localhost:8080/health
# {"status":"ok"}
```

Desde aquí ya podés hacer requests a todos los endpoints de abajo con `http://localhost:8080`.

---

## Poblar Firebase con datos de prueba

Si los endpoints devuelven listas vacías:

```bash
cd firebase
python3 seed.py
```

Esto carga: `single.test.local`, `multi.test.local`, `geo.test.local`, `weight.test.local`, `round-trip.test.local` y entradas de IP-to-Country.

---

## Levantar el DNS Interceptor

El interceptor ya está implementado. Para correrlo junto al DNS API:

```bash
docker compose up --build dns-api dns-interceptor
```

Verificar que arrancó:

```bash
docker compose logs dns-interceptor
# dns-interceptor escuchando en puerto 53
# DNS API: http://dns-api:8080
```

### Probar cada tipo de registro

```bash
# single → siempre la misma IP
nslookup single.test.local 127.0.0.1
# Address: 10.0.0.1

# multi → rota entre IPs (round-robin)
nslookup multi.test.local 127.0.0.1   # 10.0.0.2
nslookup multi.test.local 127.0.0.1   # 10.0.0.3
nslookup multi.test.local 127.0.0.1   # 10.0.0.4

# weight → distribución 70/30
nslookup weight.test.local 127.0.0.1  # 10.0.0.5 o 10.0.0.6

# geo → IP del país del cliente (necesita ip_to_country cargado)
nslookup geo.test.local 127.0.0.1     # 10.0.0.7 si cliente es CR

# round-trip → primera IP healthy
nslookup roundtrip.test.local 127.0.0.1

# dominio externo → forward a 8.8.8.8
nslookup google.com 127.0.0.1
```

Los logs del interceptor muestran cada decisión en tiempo real:

```
[query] 172.18.0.1 dominio=single.test.local
[local] single.test.local → 10.0.0.1 (tipo=single)

[query] 172.18.0.1 dominio=geo.test.local
[geo]   cliente 172.18.0.1 → país=CR
[local] geo.test.local → 10.0.0.7 (tipo=geo)

[query] 172.18.0.1 dominio=google.com
[fwd]   google.com → 8.8.8.8
```

### Prueba de concurrencia

```bash
for i in $(seq 1 20); do nslookup multi.test.local 127.0.0.1 & done; wait
```

Debe distribuir equitativamente entre las IPs del registro.

---

## Cuando tengas tu componente listo

```bash
# Health Checker
docker compose up --build dns-api dns-interceptor health-checker

# UI
docker compose up --build dns-api dns-interceptor dns-ui

# Todo junto
docker compose up --build
```

Para ver los logs de un servicio específico:

```bash
docker compose logs -f dns-api
docker compose logs -f dns-interceptor
```

---

Dentro de la red Docker el DNS API se llama como `http://dns-api:8080`. Para pruebas locales directas es `http://localhost:8080`.

---

## Endpoints que usa el Interceptor

### Verificar si un dominio existe

```
GET /api/exists?domain=<dominio>
```

```bash
curl "http://localhost:8080/api/exists?domain=single.test.local"
# {"exists":true}

curl "http://localhost:8080/api/exists?domain=no-existe.com"
# {"exists":false}
```

---

### Obtener el registro completo de un dominio

```
GET /api/record?domain=<dominio>
```

```bash
curl "http://localhost:8080/api/record?domain=single.test.local"
# {"type":"single","ip":"10.0.0.1","ips":null,"weighted_ips":null,"geo_ips":null}

curl "http://localhost:8080/api/record?domain=geo.test.local"
# {"type":"geo","geo_ips":[{"country":"CR","ips":["10.0.1.1","10.0.1.2"]},...]}
```

Campos que puede traer según el tipo:

| Campo | Tipo de registro |
|---|---|
| `ip` | single |
| `ips` | multi, round-trip |
| `weighted_ips` | weight |
| `geo_ips` | geo |

---

### Verificar si una IP está healthy

```
GET /api/ip_health?ip=<ip>
```

```bash
curl "http://localhost:8080/api/ip_health?ip=10.0.0.1"
# {"healthy":true}
```

Si la IP no tiene registro, devuelve `healthy: true` por defecto.

---

### Reenviar paquete DNS binario a 8.8.8.8

```
POST /api/dns_resolver
Body: {"data": "<paquete DNS en BASE64>"}
```

```bash
curl -X POST http://localhost:8080/api/dns_resolver \
  -H "Content-Type: application/json" \
  -d '{"data":"AAABAAABAAAAAAAGZ29vZ2xlA2NvbQAAAQAB"}'
# {"data":"<respuesta en BASE64>"}
```

El paquete debe ser el raw DNS binario codificado en BASE64. La respuesta también viene en BASE64 — decodificala y mandásela al cliente DNS.

---

### Lookup IP a País (para tipo geo)

```
GET /api/ip_to_country/lookup?ip=<ip>
```

```bash
curl "http://localhost:8080/api/ip_to_country/lookup?ip=10.0.0.5"
# {"country":"CR"}

curl "http://localhost:8080/api/ip_to_country/lookup?ip=8.8.8.8"
# {"country":""} — no hay registro, manejar como fallback aleatorio
```

---

## Endpoints que usa el Health Checker

### Registrar un voto de salud para una IP

```
POST /api/ip_health
Body: {"ip":"<ip>","checker_id":"<id>","healthy":<bool>,"latency_ms":<float>}
```

```bash
curl -X POST http://localhost:8080/api/ip_health \
  -H "Content-Type: application/json" \
  -d '{"ip":"10.0.0.1","checker_id":"checker-1","healthy":true,"latency_ms":12.5}'
# {"ok":true}
```

`healthy` es el resultado de tu health check. Se usa mayoría simple entre todos los checkers para marcar la IP como healthy/unhealthy.

---

### Registrar/actualizar un checker

```
POST /api/checkers
Body: {"checker_id":"<id>","lat":<float>,"lon":<float>,"country":"<codigo>","city":"<ciudad>"}
```

```bash
curl -X POST http://localhost:8080/api/checkers \
  -H "Content-Type: application/json" \
  -d '{"checker_id":"checker-1","lat":9.9281,"lon":-84.0907,"country":"CR","city":"San Jose"}'
# {"ok":true}
```

Llama esto al arrancar el checker para registrar tu ubicación. Se usa para el tipo `round-trip`.

---

## Endpoints que usa la UI

### Listar todos los registros DNS

```bash
curl "http://localhost:8080/api/records"
# {"records":{"single.test.local":{"type":"single","ip":"10.0.0.1",...},...}}
```

### Crear un registro

```bash
# single
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"mi-sitio.local","type":"single","ip":"10.1.0.1"}'
# {"ok":true,"domain":"mi-sitio.local"}  — 201

# multi
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"multi.local","type":"multi","ips":["10.1.0.1","10.1.0.2"]}'

# weight
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"w.local","type":"weight","weighted_ips":[{"ip":"10.1.0.1","weight":70},{"ip":"10.1.0.2","weight":30}]}'

# geo
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"geo.local","type":"geo","geo_ips":[{"country":"CR","ips":["10.1.0.1"]},{"country":"US","ips":["10.1.0.2"]}]}'
```

### Actualizar un registro

```bash
curl -X PUT http://localhost:8080/api/records/mi-sitio.local \
  -H "Content-Type: application/json" \
  -d '{"type":"single","ip":"10.1.0.99"}'
# {"ok":true}
```

### Eliminar un registro

```bash
curl -X DELETE http://localhost:8080/api/records/mi-sitio.local
# {"ok":true}
```

---

## Endpoints de IP to Country (UI)

### Listar todas las entradas

```bash
curl "http://localhost:8080/api/ip_to_country"
# {"entries":[{"cidr":"10.0.0.0/8","country":"CR","lat":9.93,"lon":-84.09},...]}
```

### Crear una entrada

```bash
curl -X POST http://localhost:8080/api/ip_to_country \
  -H "Content-Type: application/json" \
  -d '{"cidr":"192.168.1.0/24","country":"MX","lat":19.43,"lon":-99.13}'
# {"ok":true}  — 201
```

### Actualizar / Eliminar

**Importante:** en la URL el `/` del CIDR se reemplaza con `~`

```bash
# Actualizar
curl -X PUT http://localhost:8080/api/ip_to_country/192.168.1.0~24 \
  -H "Content-Type: application/json" \
  -d '{"country":"MX","lat":20.0,"lon":-100.0}'

# Eliminar
curl -X DELETE http://localhost:8080/api/ip_to_country/192.168.1.0~24
```

---

## Health check del servidor

```bash
curl http://localhost:8080/health
# {"status":"ok"}
```

---

## Códigos de respuesta

| Código | Qué significa |
|---|---|
| 200 | OK |
| 201 | Creado |
| 400 | Falta un campo requerido |
| 404 | Dominio no encontrado |
| 500 | Error interno (Firebase caído, etc.) |
| 502 | No se pudo conectar a 8.8.8.8 |
