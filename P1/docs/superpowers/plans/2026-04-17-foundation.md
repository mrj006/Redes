# P1 Foundation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establecer el esquema de Firebase, la estructura de directorios del proyecto y el Docker Compose completo con los 4 servicios comunicándose en la misma red.

**Architecture:** Docker Compose levanta 4 contenedores en una red `dns-net`. Las variables de entorno se inyectan desde un archivo `.env`. Firebase Firestore actúa como base de datos central con 4 colecciones bien definidas.

**Tech Stack:** Docker Compose v2, Firebase Firestore (REST API o Admin SDK), Python (script de seed de Firebase), bash.

---

## Estructura de archivos

```
P1/
├── docker-compose.yaml          # CREAR
├── .env.example                 # CREAR
├── .env                         # CREAR (local, no commitear)
├── firebase/
│   ├── schema.md                # CREAR — documentación del esquema
│   └── seed.py                  # CREAR — script de datos de prueba
├── dns-interceptor/             # directorio vacío por ahora (Dockerfile placeholder)
├── dns-api/                     # directorio vacío por ahora
├── health-checker/              # directorio vacío por ahora
└── dns-ui/                      # directorio vacío por ahora
```

---

### Task 1: Estructura base del proyecto

**Files:**
- Create: `P1/.env.example`
- Create: `P1/.env`
- Create: `P1/.gitignore`

- [ ] **Step 1: Crear .env.example**

```bash
cat > P1/.env.example << 'EOF'
# Firebase
FIREBASE_PROJECT_ID=tu-proyecto-id
FIREBASE_API_KEY=tu-api-key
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
CHECKER_CITY=San Jose

# DNS UI
DNS_UI_PORT=3000
EOF
```

- [ ] **Step 2: Crear .env local copiando el ejemplo**

```bash
cp P1/.env.example P1/.env
```
Editar `P1/.env` con los valores reales de Firebase.

- [ ] **Step 3: Crear .gitignore**

```bash
cat > P1/.gitignore << 'EOF'
.env
firebase-service-account.json
*.tgz
node_modules/
__pycache__/
EOF
```

- [ ] **Step 4: Commit**

```bash
cd P1
git add .env.example .gitignore
git commit -m "chore: agregar estructura base y variables de entorno del P1"
```

---

### Task 2: Esquema de Firebase

**Files:**
- Create: `P1/firebase/schema.md`

- [ ] **Step 1: Documentar el esquema de Firestore**

```bash
mkdir -p P1/firebase
cat > P1/firebase/schema.md << 'EOF'
# Esquema de Firebase Firestore — P1

## Colección: `dns_records`

Documento identificado por el nombre de dominio (ej: `www.ejemplo.com`).

```json
{
  "type": "single | multi | weight | round-trip | geo",
  "ip": "1.2.3.4",
  "ips": ["1.2.3.4", "5.6.7.8"],
  "weighted_ips": [
    {"ip": "1.2.3.4", "weight": 70},
    {"ip": "5.6.7.8", "weight": 30}
  ],
  "geo_ips": [
    {"country": "CR", "ips": ["1.2.3.4"]},
    {"country": "US", "ips": ["5.6.7.8"]}
  ],
  "health_check": {
    "type": "tcp | http",
    "timeout_ms": 3000,
    "retries": 3,
    "interval_s": 30,
    "path": "/health",
    "expected_codes": [200, 204]
  }
}
```

## Colección: `ip_health`

Documento identificado por la IP (ej: `1.2.3.4`).

```json
{
  "healthy": true,
  "votes": {"checker-1": true, "checker-2": false},
  "latency_ms": {"checker-1": 12, "checker-2": 340},
  "last_checked": "2026-04-17T10:00:00Z"
}
```

La IP se considera `healthy` si la mayoría de los votos son `true`.

## Colección: `ip_to_country`

Documento identificado por bloque CIDR (ej: `1.0.0.0/8`).

```json
{
  "country": "CR",
  "lat": 9.9281,
  "lon": -84.0907
}
```

## Colección: `health_checkers`

Documento identificado por `checker_id`.

```json
{
  "lat": 9.9281,
  "lon": -84.0907,
  "country": "CR",
  "city": "San Jose",
  "last_seen": "2026-04-17T10:00:00Z"
}
```
EOF
```

- [ ] **Step 2: Commit**

```bash
git add P1/firebase/schema.md
git commit -m "docs: agregar esquema de Firestore para el P1"
```

---

### Task 3: Script de seed de Firebase

**Files:**
- Create: `P1/firebase/seed.py`

El script usa la Firebase REST API (no requiere instalar SDK). Crea registros de prueba para poder testear cada tipo sin tener la UI lista.

- [ ] **Step 1: Crear seed.py**

```bash
cat > P1/firebase/seed.py << 'EOF'
#!/usr/bin/env python3
"""Carga registros de prueba en Firestore via REST API."""
import os
import json
import urllib.request
import urllib.error

PROJECT_ID = os.environ["FIREBASE_PROJECT_ID"]
API_KEY = os.environ["FIREBASE_API_KEY"]
BASE_URL = f"https://firestore.googleapis.com/v1/projects/{PROJECT_ID}/databases/(default)/documents"


def firestore_value(python_value):
    if isinstance(python_value, bool):
        return {"booleanValue": python_value}
    if isinstance(python_value, int):
        return {"integerValue": str(python_value)}
    if isinstance(python_value, float):
        return {"doubleValue": python_value}
    if isinstance(python_value, str):
        return {"stringValue": python_value}
    if isinstance(python_value, list):
        return {"arrayValue": {"values": [firestore_value(v) for v in python_value]}}
    if isinstance(python_value, dict):
        return {"mapValue": {"fields": {k: firestore_value(v) for k, v in python_value.items()}}}
    raise ValueError(f"Tipo no soportado: {type(python_value)}")


def to_firestore_doc(data):
    return {"fields": {k: firestore_value(v) for k, v in data.items()}}


def upsert_document(collection, doc_id, data):
    url = f"{BASE_URL}/{collection}/{doc_id}?key={API_KEY}"
    body = json.dumps(to_firestore_doc(data)).encode()
    req = urllib.request.Request(url, data=body, method="PATCH",
                                  headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as resp:
            print(f"  OK {collection}/{doc_id} ({resp.status})")
    except urllib.error.HTTPError as e:
        print(f"  ERROR {collection}/{doc_id}: {e.code} {e.read().decode()}")


def seed():
    print("Cargando registros de prueba...")

    # single
    upsert_document("dns_records", "single.test.local", {
        "type": "single",
        "ip": "10.0.0.1",
        "health_check": {"type": "tcp", "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    # multi
    upsert_document("dns_records", "multi.test.local", {
        "type": "multi",
        "ips": ["10.0.0.2", "10.0.0.3", "10.0.0.4"],
        "health_check": {"type": "tcp", "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    # weight
    upsert_document("dns_records", "weight.test.local", {
        "type": "weight",
        "weighted_ips": [
            {"ip": "10.0.0.5", "weight": 70},
            {"ip": "10.0.0.6", "weight": 30}
        ],
        "health_check": {"type": "http", "timeout_ms": 3000, "retries": 3,
                          "interval_s": 30, "path": "/health", "expected_codes": [200]}
    })

    # geo
    upsert_document("dns_records", "geo.test.local", {
        "type": "geo",
        "geo_ips": [
            {"country": "CR", "ips": ["10.0.0.7"]},
            {"country": "US", "ips": ["10.0.0.8"]}
        ],
        "health_check": {"type": "tcp", "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    # ip_health inicial (todas healthy)
    for ip in ["10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4",
               "10.0.0.5", "10.0.0.6", "10.0.0.7", "10.0.0.8"]:
        upsert_document("ip_health", ip, {
            "healthy": True,
            "votes": {"checker-1": True},
            "latency_ms": {"checker-1": 10},
            "last_checked": "2026-04-17T00:00:00Z"
        })

    # health_checker de referencia
    upsert_document("health_checkers", "checker-1", {
        "lat": 9.9281, "lon": -84.0907, "country": "CR", "city": "San Jose",
        "last_seen": "2026-04-17T00:00:00Z"
    })

    # ip_to_country de prueba
    upsert_document("ip_to_country", "10.0.0.0_8", {
        "country": "CR", "lat": 9.9281, "lon": -84.0907
    })

    print("Seed completado.")


if __name__ == "__main__":
    seed()
EOF
chmod +x P1/firebase/seed.py
```

- [ ] **Step 2: Verificar que el script corre (requiere .env con credenciales)**

```bash
cd P1
source .env && python3 firebase/seed.py
```
Salida esperada:
```
Cargando registros de prueba...
  OK dns_records/single.test.local (200)
  OK dns_records/multi.test.local (200)
  ...
Seed completado.
```

- [ ] **Step 3: Commit**

```bash
git add P1/firebase/seed.py
git commit -m "chore: agregar script de seed de Firebase para registros de prueba"
```

---

### Task 4: Docker Compose completo

**Files:**
- Create: `P1/docker-compose.yaml`

- [ ] **Step 1: Crear Dockerfiles placeholder para cada servicio**

```bash
mkdir -p P1/dns-interceptor P1/dns-api P1/health-checker P1/dns-ui

cat > P1/dns-interceptor/Dockerfile << 'EOF'
FROM alpine:3.19
RUN echo "placeholder"
CMD ["sleep", "infinity"]
EOF

cat > P1/dns-api/Dockerfile << 'EOF'
FROM alpine:3.19
RUN echo "placeholder"
CMD ["sleep", "infinity"]
EOF

cat > P1/health-checker/Dockerfile << 'EOF'
FROM alpine:3.19
RUN echo "placeholder"
CMD ["sleep", "infinity"]
EOF

cat > P1/dns-ui/Dockerfile << 'EOF'
FROM alpine:3.19
RUN echo "placeholder"
CMD ["sleep", "infinity"]
EOF
```

- [ ] **Step 2: Crear docker-compose.yaml**

```bash
cat > P1/docker-compose.yaml << 'EOF'
services:
  dns-interceptor:
    build: ./dns-interceptor
    container_name: dns-interceptor
    ports:
      - "53:53/udp"
    networks:
      - dns-net
    environment:
      - DNS_API_URL=${DNS_API_URL}
      - FIREBASE_PROJECT_ID=${FIREBASE_PROJECT_ID}
      - FIREBASE_API_KEY=${FIREBASE_API_KEY}
    depends_on:
      - dns-api
    restart: unless-stopped

  dns-api:
    build: ./dns-api
    container_name: dns-api
    ports:
      - "8080:8080"
    networks:
      - dns-net
    environment:
      - FIREBASE_PROJECT_ID=${FIREBASE_PROJECT_ID}
      - FIREBASE_API_KEY=${FIREBASE_API_KEY}
      - UPSTREAM_DNS=${UPSTREAM_DNS}
      - PORT=${DNS_API_PORT}
    restart: unless-stopped

  health-checker:
    build: ./health-checker
    container_name: health-checker
    networks:
      - dns-net
    environment:
      - FIREBASE_PROJECT_ID=${FIREBASE_PROJECT_ID}
      - FIREBASE_API_KEY=${FIREBASE_API_KEY}
      - HEALTH_CHECK_INTERVAL=${HEALTH_CHECK_INTERVAL}
      - CHECKER_ID=${CHECKER_ID}
      - CHECKER_LAT=${CHECKER_LAT}
      - CHECKER_LON=${CHECKER_LON}
      - CHECKER_COUNTRY=${CHECKER_COUNTRY}
      - CHECKER_CITY=${CHECKER_CITY}
    restart: unless-stopped

  dns-ui:
    build: ./dns-ui
    container_name: dns-ui
    ports:
      - "${DNS_UI_PORT}:3000"
    networks:
      - dns-net
    environment:
      - REACT_APP_DNS_API_URL=http://localhost:8080
      - FIREBASE_PROJECT_ID=${FIREBASE_PROJECT_ID}
      - FIREBASE_API_KEY=${FIREBASE_API_KEY}
    restart: unless-stopped

networks:
  dns-net:
    driver: bridge
EOF
```

- [ ] **Step 3: Verificar que Docker Compose levanta sin errores**

```bash
cd P1
docker compose up --build -d
```
Salida esperada: los 4 contenedores en estado `running`.

```bash
docker compose ps
```
Salida esperada:
```
NAME               STATUS    PORTS
dns-api            running   0.0.0.0:8080->8080/tcp
dns-interceptor    running   0.0.0.0:53->53/udp
dns-ui             running   0.0.0.0:3000->3000/tcp
health-checker     running
```

- [ ] **Step 4: Bajar contenedores**

```bash
docker compose down
```

- [ ] **Step 5: Commit**

```bash
git add P1/docker-compose.yaml P1/dns-interceptor/Dockerfile P1/dns-api/Dockerfile P1/health-checker/Dockerfile P1/dns-ui/Dockerfile
git commit -m "chore: agregar Docker Compose y Dockerfiles placeholder para los 4 servicios del P1"
```

---

## Resumen de lo que cubre este plan

- [x] Estructura de directorios del P1
- [x] Variables de entorno (.env.example)
- [x] Esquema documentado de Firestore
- [x] Script de seed con datos de prueba para todos los tipos de registros
- [x] Docker Compose con red compartida y variables inyectadas
- [x] Dockerfiles placeholder que permiten levantar el stack completo antes de implementar cada servicio

**Siguiente paso:** Implementar `dns-api` (plan `2026-04-17-dns-api.md`) — es la dependencia crítica del Interceptor.
