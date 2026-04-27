# Guía completa del sistema DNS — P1 Redes

**Para todo el equipo: Raúl, compañero del Health Checker, compañero de la UI**

---

## Índice

1. [¿Qué es este sistema y cómo funciona?](#1-qué-es-este-sistema-y-cómo-funciona)
2. [Estructura del repositorio](#2-estructura-del-repositorio)
3. [Requisitos para correr el proyecto](#3-requisitos-para-correr-el-proyecto)
4. [Opción A — Docker Compose (desarrollo local)](#4-opción-a--docker-compose-desarrollo-local)
5. [Opción B — Kubernetes con Helm (entrega final)](#5-opción-b--kubernetes-con-helm-entrega-final)
6. [Poblar Firebase con datos de prueba](#6-poblar-firebase-con-datos-de-prueba)
7. [Probar cada tipo de registro DNS](#7-probar-cada-tipo-de-registro-dns)
8. [Integrar tu componente al sistema](#8-integrar-tu-componente-al-sistema)
9. [Referencia completa de endpoints](#9-referencia-completa-de-endpoints)
10. [Solución de problemas comunes](#10-solución-de-problemas-comunes)
11. [Preguntas frecuentes sobre decisiones de diseño](#11-preguntas-frecuentes-sobre-decisiones-de-diseño)

---

## 1. ¿Qué es este sistema y cómo funciona?

Cuando escribís `google.com` en el navegador, tu computadora pregunta a un servidor DNS: "¿cuál es la IP de google.com?". Normalmente ese servidor es 8.8.8.8 (Google).

Este proyecto construye un DNS propio. En lugar de ir directo a 8.8.8.8, las consultas DNS pasan primero por nuestro sistema, que decide:

- Si el dominio está en nuestra base de datos (Firebase) → respondemos nosotros con la IP que queremos dar.
- Si el dominio no está → lo reenviamos a 8.8.8.8 y retornamos su respuesta.

### Los cuatro componentes

```
[Cliente DNS: nslookup / navegador / etc.]
         |
         | UDP puerto 53 (protocolo DNS)
         v
[DNS Interceptor — C++]  ←→  [DNS API — Go]  ←→  Firebase
         |                        |
         |                   [Health Checker — C]
         |
         └── si dominio no existe → reenvía a 8.8.8.8
```

| Componente | Lenguaje | Puerto | Quién lo hace |
|---|---|---|---|
| DNS Interceptor | C++ | UDP/53 | Raúl |
| DNS API | Go | HTTP/8080 | Raúl |
| Health Checker | C | — | Compañero HC |
| DNS UI | React | HTTP/3000 | Compañero UI |

### ¿Qué hace cada uno?

**DNS Interceptor:** Es el portero. Recibe todas las consultas DNS en formato binario (UDP), las decodifica, pregunta al DNS API si el dominio existe, selecciona la IP correcta según el tipo de registro y devuelve la respuesta al cliente.

**DNS API:** Es el cerebro. Tiene una API REST en Go que consulta Firebase para leer/escribir registros DNS. También tiene un cliente UDP para reenviar consultas a 8.8.8.8 cuando hace falta.

**Health Checker:** Mide si los servidores (IPs) están vivos. Hace conexiones TCP/HTTP periódicamente, calcula la latencia y reporta al DNS API. Cada instancia tiene una ubicación geográfica (lat/lon/país/ciudad).

**DNS UI:** Interfaz web para que un administrador pueda crear, modificar y eliminar registros DNS sin tocar la base de datos directamente.

### Los cinco tipos de registro

| Tipo | Comportamiento | Ejemplo |
|---|---|---|
| `single` | Una sola IP, siempre la misma | `single.test.local → 10.0.0.1` |
| `multi` | Varias IPs, rotación round-robin | Primera vez: 10.0.0.2, segunda: 10.0.0.3, … |
| `weight` | Varias IPs con peso | 70% de consultas → 10.0.0.5, 30% → 10.0.0.6 |
| `geo` | IPs por país del cliente | Cliente en CR → 10.0.1.1, cliente en US → 10.0.1.2 |
| `round-trip` | IP con menor latencia al cliente | El Health Checker más cercano eligió 10.0.0.3 |

---

## 2. Estructura del repositorio

```
P1/
├── .env                        ← credenciales Firebase y config (NO subir al repo público)
├── docker-compose.yaml         ← levanta todo con Docker Compose
├── redes-p1/                   ← Helm chart para Kubernetes
│   ├── Chart.yaml
│   ├── values.yaml
│   └── charts/
│       ├── base/               ← crea el namespace dns-p1 en K8s
│       ├── dns-api/            ← subchart del DNS API
│       ├── dns-interceptor/    ← subchart del interceptor
│       ├── health-checker/     ← stub (habilitar cuando esté listo)
│       └── dns-ui/             ← stub (habilitar cuando esté listo)
├── dns-api/                    ← código Go del DNS API
│   ├── Dockerfile
│   ├── main.go
│   └── handlers/
├── dns-interceptor/            ← código C++ del interceptor
│   ├── Dockerfile
│   ├── CMakeLists.txt
│   └── src/
│       ├── main.cpp
│       ├── dns_parser.cpp/h    ← decodifica bytes DNS → dominio
│       ├── dns_builder.cpp/h   ← construye respuesta DNS binaria
│       ├── api_client.cpp/h    ← llama al DNS API con libcurl
│       └── record_selector.cpp/h ← lógica de los 5 tipos
├── health-checker/             ← código C (compañero)
├── dns-ui/                     ← código React (compañero)
├── firebase/
│   └── seed.py                 ← script para cargar datos de prueba en Firebase
└── docs/
    ├── guia-del-sistema.md     ← este archivo
    └── documentacion.md        ← documentación oficial del proyecto
```

---

## 3. Requisitos para correr el proyecto

```bash
# Verificar que tenés Docker
docker --version
# Docker version 27.x.x

# Verificar Docker Compose
docker compose version
# Docker Compose version v2.x.x

# Para Kubernetes (opcional para desarrollo)
kubectl version --client
helm version
```

Clonar el repositorio:

```bash
git clone git@github-marroquin:IsraelHerreraC/2026-01-IC7602.git
cd 2026-01-IC7602/P1
```

Las credenciales de Firebase ya están en el archivo `.env`. No hay que crear ni configurar nada de Firebase manualmente.

---

## 4. Opción A — Docker Compose (desarrollo local)

Esta es la forma más rápida de probar. Todos los servicios corren en tu máquina.

### 4.1 Levantar solo el DNS API

```bash
docker compose up --build dns-api
```

**¿Qué hace este comando?**
- `docker compose up` = levanta los servicios
- `--build` = reconstruye la imagen Docker antes de arrancar (útil si cambiaste código)
- `dns-api` = solo levanta ese servicio, no los otros

**Logs esperados:**

```
dns-api  | [GIN-debug] GET    /health
dns-api  | [GIN-debug] GET    /api/exists
dns-api  | [GIN-debug] POST   /api/dns_resolver
dns-api  | [GIN-debug] Listening and serving HTTP on :8080
```

Eso significa que el DNS API está listo. Verificar:

```bash
curl http://localhost:8080/health
# {"status":"ok"}
```

### 4.2 Levantar el interceptor junto al API

```bash
docker compose up --build dns-api dns-interceptor
```

**¿Qué pasa internamente?**
1. Docker crea una red virtual llamada `dns-net`.
2. El DNS API arranca en esa red con el hostname `dns-api` (puerto 8080).
3. El interceptor arranca en la misma red y puede hablarle al API como `http://dns-api:8080`.
4. El interceptor expone el puerto UDP/53 en tu máquina.

**Logs esperados del interceptor:**

```
dns-interceptor  | dns-interceptor escuchando en puerto 53
dns-interceptor  | DNS API: http://dns-api:8080
```

Si ves `bind() puerto 53: Address in use`, ver sección [10. Solución de problemas](#10-solución-de-problemas-comunes).

### 4.3 Levantar todo el sistema

```bash
docker compose up --build
```

Esto levanta los cuatro servicios. Los que aún no están implementados fallarán al construir, pero no bloquean a los que sí están.

### 4.4 Ver logs en tiempo real

```bash
# Solo un servicio
docker compose logs -f dns-api
docker compose logs -f dns-interceptor

# Todos a la vez
docker compose logs -f
```

### 4.5 Detener todo

```bash
docker compose down
```

**¿Qué cambia?** Para los contenedores y elimina la red virtual. Los datos en Firebase NO se borran.

---

## 5. Opción B — Kubernetes con Helm (entrega final)

Esta es la forma en que el profesor va a evaluar el proyecto.

### 5.1 Construir las imágenes Docker

```bash
cd /ruta/a/2026-01-IC7602/P1

docker build -t dns-api:latest ./dns-api/
docker build -t dns-interceptor:latest ./dns-interceptor/
```

**¿Qué hace `docker build`?**
Lee el `Dockerfile` de cada carpeta y construye una imagen. La imagen es como una "fotografía" del programa listo para correr.

**Logs esperados:**

```
[+] Building 45.2s (12/12) FINISHED
 => [builder 1/6] FROM alpine:3.19
 => [builder 2/6] RUN apk add --no-cache g++ cmake make curl-dev
 => [builder 7/7] COPY --from=builder /app/dns_interceptor .
 => exporting to image
 => naming to dns-interceptor:latest
```

Para servicios de compañeros (cuando estén listos):

```bash
docker build -t health-checker:latest ./health-checker/
docker build -t dns-ui:latest ./dns-ui/
```

### 5.2 Cargar imágenes en el cluster

**Si usás Docker Desktop (K8s local):** Las imágenes están disponibles automáticamente. No hace falta este paso.

**Si usás kind:**

```bash
kind load docker-image dns-api:latest
kind load docker-image dns-interceptor:latest
```

**Si usás una VM en la nube:** Hay que subir las imágenes a un registry (Docker Hub, ECR, etc.) o copiarlas con `docker save | ssh`.

### 5.3 Instalar el chart

```bash
helm install redes-p1 P1/redes-p1/ \
  --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" \
  --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8"
```

**¿Qué hace `helm install`?**
- Crea el namespace `dns-p1` en Kubernetes.
- Crea un Deployment para el DNS API (le dice a K8s que corra 1 réplica del contenedor).
- Crea un Service para el DNS API (le da una IP estable dentro del cluster).
- Crea un Deployment para el interceptor con `hostNetwork: true` (para que pueda usar el puerto 53 del nodo).

**Logs esperados:**

```
NAME: redes-p1
LAST DEPLOYED: Mon Apr 27 17:07:42 2026
NAMESPACE: default
STATUS: deployed
REVISION: 1
```

### 5.4 Verificar que los pods están corriendo

```bash
kubectl get pods -n dns-p1
```

```
NAME                               READY   STATUS    RESTARTS   AGE
dns-api-6f5dfd6ff6-rh5zj           1/1     Running   0          30s
dns-interceptor-5f775bb9db-68gbl   1/1     Running   0          30s
```

`1/1 Running` significa que el pod arrancó y está saludable. Si ves `CrashLoopBackOff`, ver logs:

```bash
kubectl logs -n dns-p1 -l app=dns-interceptor
kubectl logs -n dns-p1 -l app=dns-api
```

### 5.5 Ver servicios creados

```bash
kubectl get svc -n dns-p1
```

```
NAME      TYPE        CLUSTER-IP       EXTERNAL-IP   PORT(S)    AGE
dns-api   ClusterIP   10.108.201.238   <none>        8080/TCP   30s
```

El DNS API tiene una IP interna del cluster (`10.108.x.x`). El interceptor usa `hostNetwork: true` así que no necesita Service propio — usa directamente el puerto 53 del nodo.

### 5.6 Probar desde dentro del cluster

Como el interceptor está en la red interna, la forma más fácil de probar es levantar un pod temporal:

```bash
kubectl run dns-test --image=alpine:3.19 --restart=Never -n dns-p1 --rm -i -- sh -c "
  apk add --no-cache bind-tools -q
  nslookup single.test.local dns-interceptor.dns-p1.svc.cluster.local
  nslookup github.com dns-interceptor.dns-p1.svc.cluster.local
"
```

**¿Qué hace este comando?**
- `kubectl run dns-test` = crea un pod temporal llamado dns-test.
- `--image=alpine:3.19` = usa la imagen Alpine Linux (liviana).
- `--rm -i` = borra el pod cuando termina y muestra la salida.
- `apk add bind-tools` = instala `nslookup` dentro del pod.
- Luego corre los nslookup apuntando al interceptor.

**Salida esperada:**

```
=== single.test.local ===
Server: dns-interceptor.dns-p1.svc.cluster.local
Address: 10.96.4.214#53

Non-authoritative answer:
Name: single.test.local
Address: 10.0.0.1

=== github.com ===
Non-authoritative answer:
Name: github.com
Address: 140.82.114.3
```

### 5.7 Actualizar el chart (cuando cambia el código)

```bash
# Reconstruir imagen
docker build -t dns-api:latest ./dns-api/

# Aplicar cambios al cluster
helm upgrade redes-p1 P1/redes-p1/ \
  --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" \
  --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8"
```

**¿Diferencia entre `install` y `upgrade`?**
- `helm install` = primera vez, falla si ya existe.
- `helm upgrade` = actualiza un release existente.
- `helm uninstall redes-p1` = borra todo (pods, services, namespace).

### 5.8 Modo prueba local con NodePort (si el puerto 53 está ocupado)

En Docker Desktop el puerto 53 del nodo está ocupado. Para probar localmente sin conflicto:

```bash
helm upgrade redes-p1 P1/redes-p1/ \
  --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" \
  --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8" \
  --set dns-interceptor.hostNetwork=false \
  --set dns-interceptor.service.enabled=true \
  --set "dns-interceptor.env.INTERCEPTOR_PORT=5300" \
  --set dns-interceptor.service.targetPort=5300
```

Esto expone el interceptor en el NodePort 30053. Para probar desde dentro del cluster se accede a él normalmente por el Service.

---

## 6. Poblar Firebase con datos de prueba

Si los registros DNS no existen en Firebase, todos los dominios de prueba serán reenviados a 8.8.8.8 y devolverán NXDOMAIN.

```bash
cd P1/firebase
python3 seed.py
```

**¿Qué carga el script?**

| Dominio | Tipo | IPs |
|---|---|---|
| `single.test.local` | single | 10.0.0.1 |
| `multi.test.local` | multi | 10.0.0.2, 10.0.0.3, 10.0.0.4 |
| `weight.test.local` | weight | 10.0.0.5 (70%), 10.0.0.6 (30%) |
| `geo.test.local` | geo | CR → 10.0.1.1, US → 10.0.1.2 |
| `round-trip.test.local` | round-trip | 10.0.0.8, 10.0.0.9, 10.0.0.10 |

También carga entradas de IP-to-Country para que el tipo `geo` pueda determinar el país del cliente.

---

## 7. Probar cada tipo de registro DNS

### Con Docker Compose

```bash
# Asegurate de que los servicios están corriendo:
docker compose up --build dns-api dns-interceptor -d

# single → siempre la misma IP
nslookup single.test.local 127.0.0.1
# Respuesta esperada:
# Name: single.test.local
# Address: 10.0.0.1

# multi → round-robin (rota en cada consulta)
nslookup multi.test.local 127.0.0.1   # → 10.0.0.2
nslookup multi.test.local 127.0.0.1   # → 10.0.0.3
nslookup multi.test.local 127.0.0.1   # → 10.0.0.4
nslookup multi.test.local 127.0.0.1   # → 10.0.0.2 (vuelve al principio)

# weight → distribución probabilística (70/30)
nslookup weight.test.local 127.0.0.1  # → 10.0.0.5 o 10.0.0.6

# geo → IP según país del cliente
nslookup geo.test.local 127.0.0.1     # → 10.0.1.1 si cliente es de CR

# round-trip → IP con menor latencia según Health Checker
nslookup round-trip.test.local 127.0.0.1

# dominio externo → forward a 8.8.8.8
nslookup google.com 127.0.0.1
nslookup github.com 127.0.0.1
```

### Leer los logs del interceptor mientras probás

```bash
# En una terminal aparte:
docker compose logs -f dns-interceptor
```

Verás en tiempo real qué decisión tomó el interceptor por cada consulta:

```
[query] 172.18.0.1 dominio=single.test.local
[local] single.test.local → 10.0.0.1 (tipo=single)

[query] 172.18.0.1 dominio=multi.test.local
[local] multi.test.local → 10.0.0.2 (tipo=multi)

[query] 172.18.0.1 dominio=geo.test.local
[geo]   cliente 172.18.0.1 → país=CR
[local] geo.test.local → 10.0.1.1 (tipo=geo)

[query] 172.18.0.1 dominio=google.com
[fwd]   google.com → 8.8.8.8
```

**¿Qué significa cada línea?**
- `[query]` = llegó una consulta DNS del cliente con esa IP.
- `[local]` = el interceptor respondió desde Firebase con esa IP.
- `[geo]` = se hizo lookup de país para ese cliente.
- `[fwd]` = dominio no encontrado en Firebase, se reenvió a 8.8.8.8.

### Prueba de concurrencia (multi)

```bash
for i in $(seq 1 20); do nslookup multi.test.local 127.0.0.1 & done; wait
```

Lanza 20 consultas simultáneas. Verificar en los logs que distribuye entre las tres IPs equitativamente. Esto prueba que el interceptor maneja threads correctamente.

### Simular IP unhealthy

```bash
# Marcar IP como unhealthy
curl -X POST http://localhost:8080/api/ip_health \
  -H "Content-Type: application/json" \
  -d '{"ip":"10.0.0.1","checker_id":"test","healthy":false,"latency_ms":0}'

# Ahora single.test.local debe reenviar a 8.8.8.8 porque la IP está unhealthy
nslookup single.test.local 127.0.0.1
```

Log esperado:

```
[query] 172.18.0.1 dominio=single.test.local
[fwd]   single.test.local → 8.8.8.8  ← reenvía porque IP unhealthy
```

Restaurar:

```bash
curl -X POST http://localhost:8080/api/ip_health \
  -H "Content-Type: application/json" \
  -d '{"ip":"10.0.0.1","checker_id":"test","healthy":true,"latency_ms":5}'
```

---

## 8. Integrar tu componente al sistema

### Para el compañero del Health Checker

Tu servicio necesita:

1. **Registrarse con su ubicación** al arrancar:

```bash
curl -X POST http://dns-api:8080/api/checkers \
  -H "Content-Type: application/json" \
  -d '{
    "checker_id": "checker-cr-1",
    "lat": 9.9281,
    "lon": -84.0907,
    "country": "CR",
    "city": "San Jose"
  }'
# Respuesta: {"ok":true}
```

2. **Reportar el resultado de cada health check:**

```bash
curl -X POST http://dns-api:8080/api/ip_health \
  -H "Content-Type: application/json" \
  -d '{
    "ip": "10.0.0.1",
    "checker_id": "checker-cr-1",
    "healthy": true,
    "latency_ms": 12.5
  }'
# Respuesta: {"ok":true}
```

**¿Qué hace el DNS API con esto?**
Guarda el voto en Firebase. Cuando hay múltiples checkers, usa mayoría simple para decidir si la IP está healthy. La latencia se usa para el tipo `round-trip`.

La variable de entorno `DNS_API_URL` te da la URL del API. En Docker Compose es `http://dns-api:8080`. En K8s es `http://dns-api.dns-p1.svc.cluster.local:8080`.

**Para habilitar tu subchart en K8s:**

```bash
# Construir tu imagen
docker build -t health-checker:latest ./health-checker/

# Instalar/actualizar el chart habilitando el health-checker
helm upgrade redes-p1 P1/redes-p1/ \
  --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" \
  --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8" \
  --set health-checker.enabled=true \
  --set health-checker.image.repository=health-checker:latest
```

El archivo `P1/redes-p1/charts/health-checker/values.yaml` tiene los parámetros que podés ajustar (variables de entorno, número de réplicas, etc.).

### Para el compañero de la DNS UI

Tu frontend necesita apuntar al DNS API para hacer los CRUD de registros.

En Docker Compose la URL es `http://localhost:8080`. En K8s tenés que usar el Service del DNS API.

Los endpoints disponibles para la UI están en la sección [9. Referencia completa de endpoints](#9-referencia-completa-de-endpoints).

**Para habilitar tu subchart en K8s:**

```bash
docker build -t dns-ui:latest ./dns-ui/

helm upgrade redes-p1 P1/redes-p1/ \
  --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" \
  --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8" \
  --set dns-ui.enabled=true \
  --set dns-ui.image.repository=dns-ui:latest
```

---

## 9. Referencia completa de endpoints

### Interceptor (necesitás estos para el Health Checker y la UI indirectamente)

#### Verificar si un dominio existe

```
GET /api/exists?domain=<dominio>
```

```bash
curl "http://localhost:8080/api/exists?domain=single.test.local"
# {"exists":true}

curl "http://localhost:8080/api/exists?domain=no-existe.com"
# {"exists":false}
```

#### Obtener el registro completo de un dominio

```
GET /api/record?domain=<dominio>
```

```bash
curl "http://localhost:8080/api/record?domain=single.test.local"
# {"type":"single","ip":"10.0.0.1","ips":null,"weighted_ips":null,"geo_ips":null}

curl "http://localhost:8080/api/record?domain=multi.test.local"
# {"type":"multi","ips":["10.0.0.2","10.0.0.3","10.0.0.4"],...}

curl "http://localhost:8080/api/record?domain=weight.test.local"
# {"type":"weight","weighted_ips":[{"ip":"10.0.0.5","weight":70},{"ip":"10.0.0.6","weight":30}],...}

curl "http://localhost:8080/api/record?domain=geo.test.local"
# {"type":"geo","geo_ips":[{"country":"CR","ips":["10.0.1.1","10.0.1.2"]},{"country":"US","ips":["10.0.1.3"]}],...}
```

#### Verificar si una IP está healthy

```
GET /api/ip_health?ip=<ip>
```

```bash
curl "http://localhost:8080/api/ip_health?ip=10.0.0.1"
# {"healthy":true}

# Si no hay registro para la IP, devuelve healthy:true por defecto
curl "http://localhost:8080/api/ip_health?ip=99.99.99.99"
# {"healthy":true}
```

#### Reenviar paquete DNS binario a 8.8.8.8

```
POST /api/dns_resolver
Body: {"data": "<paquete DNS binario en BASE64>"}
```

```bash
curl -X POST http://localhost:8080/api/dns_resolver \
  -H "Content-Type: application/json" \
  -d '{"data":"AAABAAABAAAAAAAGZ29vZ2xlA2NvbQAAAQAB"}'
# {"data":"<respuesta en BASE64>"}
```

#### Lookup IP a País

```
GET /api/ip_to_country/lookup?ip=<ip>
```

```bash
curl "http://localhost:8080/api/ip_to_country/lookup?ip=10.0.0.5"
# {"country":"CR"}

# Si no hay registro para esa IP
curl "http://localhost:8080/api/ip_to_country/lookup?ip=8.8.8.8"
# {"country":""}
```

---

### Para el Health Checker

#### Reportar resultado de health check

```
POST /api/ip_health
```

```bash
curl -X POST http://localhost:8080/api/ip_health \
  -H "Content-Type: application/json" \
  -d '{
    "ip": "10.0.0.1",
    "checker_id": "checker-cr-1",
    "healthy": true,
    "latency_ms": 12.5
  }'
# {"ok":true}
```

#### Registrar la ubicación del checker

```
POST /api/checkers
```

```bash
curl -X POST http://localhost:8080/api/checkers \
  -H "Content-Type: application/json" \
  -d '{
    "checker_id": "checker-cr-1",
    "lat": 9.9281,
    "lon": -84.0907,
    "country": "CR",
    "city": "San Jose"
  }'
# {"ok":true}
```

---

### Para la UI — CRUD de registros DNS

#### Listar todos los registros

```bash
curl "http://localhost:8080/api/records"
# {"records":{"single.test.local":{"type":"single","ip":"10.0.0.1"},...}}
```

#### Crear un registro

```bash
# single
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"mi-sitio.local","type":"single","ip":"10.1.0.1"}'
# {"ok":true,"domain":"mi-sitio.local"}  — HTTP 201

# multi
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"multi.local","type":"multi","ips":["10.1.0.1","10.1.0.2","10.1.0.3"]}'

# weight
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"w.local","type":"weight","weighted_ips":[{"ip":"10.1.0.1","weight":70},{"ip":"10.1.0.2","weight":30}]}'

# geo
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"geo.local","type":"geo","geo_ips":[{"country":"CR","ips":["10.1.0.1"]},{"country":"US","ips":["10.1.0.2"]}]}'

# round-trip
curl -X POST http://localhost:8080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"rt.local","type":"round-trip","ips":["10.1.0.1","10.1.0.2","10.1.0.3"]}'
```

#### Actualizar un registro

```bash
curl -X PUT http://localhost:8080/api/records/mi-sitio.local \
  -H "Content-Type: application/json" \
  -d '{"type":"single","ip":"10.1.0.99"}'
# {"ok":true}
```

#### Eliminar un registro

```bash
curl -X DELETE http://localhost:8080/api/records/mi-sitio.local
# {"ok":true}
```

---

### Para la UI — CRUD de IP to Country

#### Listar todas las entradas

```bash
curl "http://localhost:8080/api/ip_to_country"
# {"entries":[{"cidr":"10.0.0.0/8","country":"CR","lat":9.93,"lon":-84.09},...]}
```

#### Crear una entrada

```bash
curl -X POST http://localhost:8080/api/ip_to_country \
  -H "Content-Type: application/json" \
  -d '{"cidr":"192.168.1.0/24","country":"MX","lat":19.43,"lon":-99.13}'
# {"ok":true}  — HTTP 201
```

#### Actualizar / Eliminar

**Importante:** en la URL el `/` del CIDR se reemplaza con `~` para evitar problemas con el path de la URL.

```bash
# Actualizar
curl -X PUT http://localhost:8080/api/ip_to_country/192.168.1.0~24 \
  -H "Content-Type: application/json" \
  -d '{"country":"MX","lat":20.0,"lon":-100.0}'

# Eliminar
curl -X DELETE http://localhost:8080/api/ip_to_country/192.168.1.0~24
```

---

### Health del servidor

```bash
curl http://localhost:8080/health
# {"status":"ok"}
```

---

## Códigos de respuesta HTTP

| Código | Qué significa |
|---|---|
| 200 | OK, operación exitosa |
| 201 | Creado (registro nuevo) |
| 400 | Falta un campo requerido o el formato es incorrecto |
| 404 | Dominio/registro no encontrado |
| 500 | Error interno (Firebase caído, credenciales incorrectas, etc.) |
| 502 | No se pudo conectar a 8.8.8.8 para el forward |

---

## 10. Solución de problemas comunes

### "bind() puerto 53: Address in use"

El puerto 53 ya está ocupado en tu máquina. Causa más común: `systemd-resolved` en Linux.

**Solución temporal (para pruebas):**

```bash
sudo systemctl stop systemd-resolved
docker compose up --build dns-api dns-interceptor
# Al terminar:
sudo systemctl start systemd-resolved
```

**En Docker Desktop (K8s):** Usar el modo NodePort descrito en [5.8](#58-modo-prueba-local-con-nodeport-si-el-puerto-53-está-ocupado).

---

### "Permission denied on resource project ..."

Las credenciales de Firebase son incorrectas o para el proyecto equivocado.

Verificar que el `.env` tiene:
```
FIREBASE_PROJECT_ID=dns-p1-redes
FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8
```

Si usás Helm, pasar las credenciales correctas con `--set`.

---

### Pod en CrashLoopBackOff

```bash
# Ver los logs del pod que falla
kubectl logs -n dns-p1 -l app=dns-interceptor
kubectl logs -n dns-p1 -l app=dns-api

# Ver el estado detallado
kubectl describe pod -n dns-p1 <nombre-del-pod>
```

---

### nslookup responde NXDOMAIN para dominios de prueba

Causas posibles:

1. **Firebase no tiene datos:** correr `python3 firebase/seed.py`.
2. **DNS API no puede conectarse a Firebase:** revisar logs con `docker compose logs dns-api`.
3. **Interceptor no puede conectarse al DNS API:** revisar variable `DNS_API_URL`.

Diagnóstico rápido:

```bash
# Verificar que el DNS API puede consultar Firebase
curl "http://localhost:8080/api/exists?domain=single.test.local"
# Si devuelve {"exists":false} cuando debería ser true → problema de Firebase/seed
# Si la conexión falla → problema de credenciales o red
```

---

### La imagen Docker no se construye

```bash
# Ver el error completo
docker build -t dns-interceptor:latest ./dns-interceptor/ 2>&1 | tail -30

# Si falta curl-dev o alguna librería:
# La imagen base es alpine:3.19, las dependencias están en el Dockerfile
```

---

## 11. Preguntas frecuentes sobre decisiones de diseño

### ¿Por qué el interceptor está en C++ y el API en Go?

El enunciado lo especifica. C++ se eligió para el interceptor porque permite control directo sobre sockets UDP a bajo nivel. Go se eligió para el API porque tiene librerías HTTP maduras (Gin) y maneja concurrencia con goroutines de forma más sencilla.

### ¿Por qué el interceptor le habla al DNS API en vez de a Firebase directamente?

Separación de responsabilidades. El interceptor es UDP y binario — no tiene lógica de base de datos. El DNS API es el único que sabe cómo hablar con Firebase. Si mañana cambiamos de Firebase a otra base de datos, solo cambia el API, no el interceptor.

### ¿Por qué se usa BASE64 para comunicar el interceptor con el API?

Los paquetes DNS son bytes binarios. HTTP/JSON no puede transportar bytes arbitrarios directamente. BASE64 convierte esos bytes en texto ASCII que sí puede ir en un JSON. Se usa BASE64 estándar (con `+` y `/`), igual que Go's `encoding/base64.StdEncoding`.

### ¿Por qué el interceptor usa `std::thread::detach` en lugar de un thread pool?

Para el alcance de este proyecto, crear un thread por paquete es suficiente. El `detach` hace que el thread se limpie solo al terminar. Un thread pool sería más eficiente en producción real, pero añade complejidad innecesaria para un proyecto académico.

### ¿Cómo es thread-safe el round-robin para `multi`?

Usamos `std::atomic<uint64_t>` que se incrementa con `fetch_add(1)`. Las operaciones atómicas son thread-safe sin mutex — dos threads pueden hacer `fetch_add` simultáneamente sin que se pierda ningún incremento.

### ¿Por qué el tipo `weight` usa `thread_local mt19937`?

Para generación de números aleatorios en threads concurrentes. Si todos los threads compartieran un mismo `mt19937` con mutex, crearían un cuello de botella. Con `thread_local`, cada thread tiene su propio generador inicializado con `random_device`, lo que es thread-safe y eficiente.

### ¿Qué pasa si el Health Checker no está corriendo?

`ip_is_healthy` devuelve `true` por defecto cuando no hay datos en Firebase. Esto es una decisión deliberada: el sistema funciona sin el Health Checker, simplemente sin la capacidad de descartar IPs unhealthy. El interceptor no falla si algún componente no está disponible.

### ¿Por qué `hostNetwork: true` en el Deployment del interceptor?

En Kubernetes, los pods tienen su propia red interna. El puerto 53 en esa red lo usa CoreDNS (el DNS interno del cluster). Si el interceptor intenta bindear el puerto 53 en la red del pod, conflicta con CoreDNS. Con `hostNetwork: true`, el pod usa directamente la red del nodo (la máquina real), donde el puerto 53 está disponible. El interceptor entonces es accesible en el puerto 53 de la IP del nodo, no de la IP del pod.

### ¿Por qué el `.env` está en el repo?

Para facilitar el trabajo del equipo en este proyecto académico. En un proyecto real, las credenciales NUNCA van en el repositorio — se usarían Kubernetes Secrets o un vault de credenciales.

### ¿Por qué el DNS API tiene un cliente UDP propio para reenviar a 8.8.8.8?

El interceptor no hace UDP hacia 8.8.8.8 directamente porque:
1. Mantiene la arquitectura limpia: el interceptor solo habla HTTP con el API.
2. El API puede cachear, hacer retry, o cambiar el upstream DNS sin tocar el interceptor.
3. El interceptor no necesita manejar dos protocolos (UDP cliente + UDP servidor).

### ¿Por qué el Helm chart tiene stubs para health-checker y dns-ui con `enabled: false`?

Para que el chart padre sea completo desde el inicio. Cuando el compañero termine su componente, solo necesita cambiar `enabled: true` y apuntar a su imagen. Sin los stubs, habría que modificar el `Chart.yaml` del chart padre más tarde, lo que podría causar conflictos de merge en el repositorio compartido.
