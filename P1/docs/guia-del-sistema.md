# Guía completa del sistema DNS — P1 Redes

---

## Índice

1. [¿Qué es este sistema y cómo funciona?](#1-qué-es-este-sistema-y-cómo-funciona)
2. [Estructura del repositorio](#2-estructura-del-repositorio)
3. [Requisitos para correr el proyecto](#3-requisitos-para-correr-el-proyecto)
4. [Nota sobre Docker Compose](#4-nota-sobre-docker-compose)
5. [Kubernetes con Helm (método oficial de entrega)](#5-kubernetes-con-helm-método-oficial-de-entrega)
   - [5.9 Fallback si no podés parar systemd-resolved](#59-fallback-si-no-podés-parar-systemd-resolved-wsl2-con-restricciones)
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

- Si el dominio está en nuestra base de datos (Firebase) → respondemos con la IP que el administrador configuró para ese dominio. Esa IP puede ser una sola, varias en rotación, o una distinta según el país del cliente — depende del tipo de registro configurado en la UI.
- Si el dominio no está → lo reenviamos a **8.8.8.8**, que es el servidor DNS público de Google y conoce la IP real de cualquier dominio de internet. Tomamos su respuesta (por ejemplo: `github.com → 140.82.114.3`) y la retornamos al cliente como si nosotros la hubiéramos resuelto.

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

| Componente      | Lenguaje | Puerto    | 
|-----------------|----------|-----------|
| DNS Interceptor | C++      | UDP/53    | 
| DNS API         | Go       | HTTP/8080 | 
| Health Checker  | C        | —         | 
| DNS UI          | React    | HTTP/3000 |

### ¿Qué hace cada uno?

**DNS Interceptor:** Es el portero. Recibe todas las consultas DNS en formato binario (UDP), las decodifica, pregunta al DNS API si el dominio existe, selecciona la IP correcta según el tipo de registro y devuelve la respuesta al cliente.

**DNS API:** Es el cerebro. Tiene una API REST en Go que consulta Firebase para leer/escribir registros DNS. También tiene un cliente UDP para reenviar consultas a 8.8.8.8 cuando hace falta.

**Health Checker:** Mide si los servidores (IPs) están vivos. Hace conexiones TCP/HTTP periódicamente, calcula la latencia y reporta al DNS API. Cada instancia tiene una ubicación geográfica (lat/lon/país/ciudad).

**DNS UI:** Interfaz web para que un administrador pueda crear, modificar y eliminar registros DNS sin tocar la base de datos directamente.

### Los cinco tipos de registro

| Tipo         | Comportamiento                   | Ejemplo                                              |
|--------------|----------------------------------|------------------------------------------------------|
| `single`     | Una sola IP, siempre la misma    | `single.test.local → 8.8.8.8`                        |
| `multi`      | Varias IPs, rotación round-robin | Primera vez: 8.8.8.8, segunda: 1.1.1.1, …            |
| `weight`     | Varias IPs con peso              | 70% de consultas → 8.8.8.8, 30% → 1.1.1.1            |
| `geo`        | IPs por país del cliente         | Cliente en CR → 8.8.8.8, cliente en US → 1.1.1.1    |
| `round-trip` | IP con menor latencia al cliente | Health Checker eligió 8.8.8.8 (66ms vs 72ms)         |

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
│       ├── health-checker/     ← habilitado, imagen health-checker:latest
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
├── health-checker/             ← código C (daemon de monitoreo)
│   ├── Dockerfile
│   ├── CMakeLists.txt
│   └── src/
│       ├── main.c
│       ├── tcp_checker.c/h     ← check TCP con socket POSIX no-bloqueante
│       ├── http_checker.c/h    ← check HTTP con libcurl y basic auth
│       └── api_client.c/h      ← llama al DNS API para registrarse y reportar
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

# Para Kubernetes (requerido para la entrega)
kubectl version --client
helm version
kind version
```

Clonar el repositorio:

```bash
git clone git@github-marroquin:IsraelHerreraC/2026-01-IC7602.git
cd 2026-01-IC7602/P1
```

Las credenciales de Firebase ya están en el archivo `.env`. No hay que crear ni configurar nada de Firebase manualmente.

---

## 4. Nota sobre Docker Compose

El repositorio incluye un `docker-compose.yaml` como entregable requerido por el enunciado. Puede usarse para debuggear un componente individual en su máquina local durante el desarrollo.

**La revisión con el profesor y la entrega oficial se hacen con Kubernetes y Helm** (sección 5). No usar Docker Compose para presentar el proyecto.

Para levantar un servicio individual en local si necesitás debuggear:

```bash
docker compose up --build dns-api          # solo el API
docker compose up --build dns-interceptor  # interceptor + API
docker compose logs -f dns-api             # ver logs
docker compose down                        # apagar todo
```

---

## 5. Kubernetes con Helm (método oficial de entrega)

Esta es la forma en que el profesor va a evaluar el proyecto. Usamos **kind** para crear el cluster, igual que en el P0.

### 5.0 Requisitos previos (una sola vez)

#### kind

```bash
curl -Lo ./kind https://kind.sigs.k8s.io/dl/v0.27.0/kind-linux-amd64
chmod +x ./kind
sudo mv ./kind /usr/local/bin/kind
kind version
# kind v0.27.0
```

#### kubectl

```bash
sudo snap install kubectl --classic
echo 'export PATH=$PATH:/snap/bin' >> ~/.bashrc && source ~/.bashrc
kubectl version --client
```

#### Docker Engine (si usás WSL2)

Docker Desktop en WSL2 causa conflictos con el puerto 53 que no se pueden resolver mediante configuración. La solución es usar Docker Engine nativo en WSL2:

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER
sudo service docker start
```

> Desinstalar Docker Desktop desde Windows antes de instalar Docker Engine.

#### Fix de DNS tunneling en WSL2 (una sola vez por máquina)

WSL2 versión 2.x activa por defecto un DNS tunnel interno en `10.255.255.254:53` que bloquea el puerto 53. Hay que desactivarlo:

```bash
echo -e "[wsl2]\ndnsTunneling=false" | tee /mnt/c/Users/$(whoami)/.wslconfig
```

Luego desde PowerShell en Windows:

```powershell
wsl --shutdown
```

Volver a abrir la terminal WSL2. Verificar que `10.255.255.254:53` ya no aparece:

```bash
sudo ss -tulpn | grep ':53'
```

### 5.1 Crear el cluster de kind

El repositorio incluye dos configuraciones de cluster. **Usar `kind-cluster-demo.yaml` para la entrega y la revisión con el profesor.**

| Archivo | Puerto DNS en el host | Cuándo usarlo |
|---|---|---|
| `kind-cluster-demo.yaml` | **53** (estándar) | Entrega, demo con el profesor |
| `kind-cluster.yaml` | 30053 | Desarrollo en WSL2 si el puerto 53 está ocupado |

#### Paso previo en Linux/WSL2: liberar el puerto 53

En Ubuntu y WSL2 el servicio `systemd-resolved` ocupa el puerto 53. Hay que detenerlo antes de crear el cluster con `kind-cluster-demo.yaml`:

```bash
sudo systemctl stop systemd-resolved
```

Esto desactiva temporalmente el DNS del sistema operativo. Al terminar la sesión de trabajo se reactiva (ver sección 5.8).

> **WSL2:** Si obtenés `Bind for 0.0.0.0:53 failed: port is already allocated`, verificá que completaste el fix de DNS tunneling de la sección 5.0 (`dnsTunneling=false` en `.wslconfig` + `wsl --shutdown`). Ese paso es obligatorio en WSL2 antes de crear el cluster.

#### Crear el cluster

```bash
# Posicionarse en la carpeta P1
cd ~/proyectos/PO-Redes/P1

kind create cluster --name redes-p1 --config redes-p1/kind-cluster-demo.yaml
```

**¿Qué hace esto?**
Crea un cluster de Kubernetes dentro de un contenedor Docker. El archivo `kind-cluster-demo.yaml` mapea el puerto **53 UDP** del host al cluster (para que `nslookup` funcione sin flags especiales) y el puerto **30080 TCP** para el DNS API.

**Salida esperada:**
```
Creating cluster "redes-p1" ...
 ✓ Ensuring node image (kindest/node:v1.32.2)
 ✓ Preparing nodes
 ✓ Writing configuration
 ✓ Starting control-plane
 ✓ Installing CNI
 ✓ Installing StorageClass
Set kubectl context to "kind-redes-p1"
```

Verificar que kubectl apunta al cluster correcto:

```bash
kubectl config use-context kind-redes-p1
kubectl cluster-info --context kind-redes-p1
```

### 5.2 Construir las imágenes Docker

```bash
docker build -t dns-api:latest ./dns-api/
docker build -t dns-interceptor:latest ./dns-interceptor/
docker build -t health-checker:latest ./health-checker/
```

**Salida esperada:**
```
[+] Building 45.2s (12/12) FINISHED
 => [builder] FROM alpine:3.19
 => exporting to image
 => naming to dns-api:latest
```

Para la DNS UI (cuando esté lista):

```bash
docker build -t dns-ui:latest ./dns-ui/
```

### 5.3 Cargar imágenes en el cluster

A diferencia de Docker Desktop, kind necesita que las imágenes se carguen explícitamente:

```bash
kind load docker-image dns-api:latest --name redes-p1
kind load docker-image dns-interceptor:latest --name redes-p1
kind load docker-image health-checker:latest --name redes-p1
```

**Salida esperada:**
```
Image: "dns-api:latest" with ID "sha256:..." not yet present on node "redes-p1-control-plane", loading...
Image: "dns-interceptor:latest" with ID "sha256:..." not yet present on node "redes-p1-control-plane", loading...
Image: "health-checker:latest" with ID "sha256:..." not yet present on node "redes-p1-control-plane", loading...
```

Para la DNS UI:
```bash
kind load docker-image dns-ui:latest --name redes-p1
```

### 5.4 Instalar el chart

> **Importante:** Copiar el comando completo en una sola línea. Si se parte en dos líneas al pegar, el terminal lo interpretará como dos comandos separados y fallará.

```bash
helm install redes-p1 redes-p1/ --namespace dns-p1 --create-namespace --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8"
```

**¿Qué hace `helm install`?**
- Crea el namespace `dns-p1` en Kubernetes.
- Despliega el DNS API con un Service NodePort en el puerto 30080.
- Despliega el DNS Interceptor con un Service NodePort en el puerto 30053 UDP.
- Despliega el Health Checker como daemon de monitoreo (registra la instancia en `POST /api/checkers` y reporta salud de IPs periódicamente).

**Salida esperada:**
```
NAME: redes-p1
LAST DEPLOYED: Mon Apr 27 18:45:02 2026
NAMESPACE: default
STATUS: deployed
REVISION: 1
```

### 5.5 Verificar que los pods están corriendo

```bash
kubectl get pods -n dns-p1
```

**Salida esperada (esperar ~15 segundos):**
```
NAME                               READY   STATUS    RESTARTS   AGE
dns-api-8467cc5c47-4sd9w           1/1     Running   0          20s
dns-interceptor-688448c575-5p946   1/1     Running   0          20s
health-checker-7c9f64d8b-x2p7k     1/1     Running   0          20s
```

`1/1 Running` = el pod está saludable. Si ves `CrashLoopBackOff`:

```bash
kubectl logs -n dns-p1 -l app=dns-interceptor
kubectl logs -n dns-p1 -l app=dns-api
kubectl logs -n dns-p1 -l app=health-checker
```

Ver servicios:

```bash
kubectl get svc -n dns-p1
```

```
NAME              TYPE       CLUSTER-IP      EXTERNAL-IP   PORT(S)          AGE
dns-api           NodePort   10.96.x.x       <none>        8080:30080/TCP   20s
dns-interceptor   NodePort   10.96.x.x       <none>        53:30053/UDP     20s
```

### 5.6 Probar el sistema

Con `kind-cluster-demo.yaml`, el interceptor está disponible en el puerto 53 estándar. No se necesita ningún flag especial en `nslookup`:

```bash
# single → siempre la misma IP
nslookup single.test.local 127.0.0.1
# Address: 10.0.0.1

# multi → round-robin
nslookup multi.test.local 127.0.0.1
# Address: 10.0.0.2
nslookup multi.test.local 127.0.0.1
# Address: 10.0.0.3

# dominio externo → forward a 8.8.8.8
nslookup github.com 127.0.0.1
# Address: 140.82.114.3

# DNS API accesible en puerto 30080
curl http://localhost:30080/health
# {"status":"ok"}

curl "http://localhost:30080/api/exists?domain=single.test.local"
# {"exists":true}
```

### 5.6.1 Validación avanzada: apuntar resolv.conf al interceptor

Esta es la validación que el profesor recomienda en el enunciado. Consiste en hacer que **todo el sistema operativo** use el interceptor como DNS, no solo `nslookup`.

**Paso 1 — Hacer backup y apuntar al interceptor:**

```bash
sudo cp /etc/resolv.conf /etc/resolv.conf.backup
echo "nameserver 127.0.0.1" | sudo tee /etc/resolv.conf
```

**Paso 2 — Verificar que el sistema resuelve a través del interceptor:**

```bash
curl -I https://github.com
```

Debe responder `HTTP/2 200`. Esto confirma que la resolución DNS del sistema operativo funciona a través del interceptor.

**Paso 3 — Confirmar en los logs del interceptor que el tráfico pasó por él:**

```bash
kubectl logs -n dns-p1 -l app=dns-interceptor --since=1m
```

Buscar líneas como:

```
[query] 10.244.0.1 dominio=api.github.com
[fwd]   api.github.com → 8.8.8.8
```

Esto confirma que la consulta DNS de `github.com` entró al interceptor y fue forwardeada a 8.8.8.8. El sistema entero está usando nuestro DNS.

**Paso 4 — Restaurar resolv.conf al terminar:**

```bash
sudo cp /etc/resolv.conf.backup /etc/resolv.conf
```

### 5.7 Actualizar el chart (cuando cambia el código)

```bash
# 1. Reconstruir la imagen
docker build -t dns-api:latest ./dns-api/

# 2. Recargar en kind
kind load docker-image dns-api:latest --name redes-p1

# 3. Reiniciar el pod para que tome la nueva imagen
kubectl rollout restart deployment/dns-api -n dns-p1
```

### 5.8 Destruir el cluster y restaurar el sistema

```bash
# Restaurar resolv.conf si lo modificaste
sudo cp /etc/resolv.conf.backup /etc/resolv.conf

# Eliminar el cluster
kind delete cluster --name redes-p1

# Reactivar el DNS del sistema operativo
sudo systemctl start systemd-resolved
```

Para recrear el cluster desde cero:

```bash
sudo systemctl stop systemd-resolved
kind create cluster --name redes-p1 --config redes-p1/kind-cluster-demo.yaml
```

---

## 5.9 Fallback: si el puerto 53 sigue ocupado después del fix de WSL2

Si después de aplicar `dnsTunneling=false` y reiniciar WSL2 el puerto 53 sigue ocupado, la causa es `systemd-resolved` (visible en `127.0.0.53`). Se detiene con:

```bash
sudo systemctl stop systemd-resolved
```

Si aun así el cluster no puede bindear el puerto 53, usá `kind-cluster.yaml` como fallback de desarrollo:

### Alternativa A — kind con puerto 30053

```bash
kind create cluster --name redes-p1 --config redes-p1/kind-cluster.yaml

# Las pruebas requieren el flag -port
nslookup -port=30053 single.test.local 127.0.0.1
nslookup -port=30053 github.com 127.0.0.1
```

Esta alternativa **no usa el puerto 53 estándar**. Es suficiente para desarrollo pero no para la demo oficial.

### Alternativa B — Docker Compose en el puerto 53

Docker Compose puede escuchar directamente en el puerto 53 si `systemd-resolved` está detenido. A diferencia de kind, Docker tiene permisos para bindear ese puerto sin configuración adicional.

```bash
# 1. Liberar el puerto 53
sudo systemctl stop systemd-resolved

# 2. Crear .env en P1/ con estas variables
cat > .env << 'EOF'
FIREBASE_PROJECT_ID=dns-p1-redes
FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8
DNS_API_URL=http://dns-api:8080
UPSTREAM_DNS=8.8.8.8
DNS_API_PORT=8080
INTERCEPTOR_PORT=53
EOF

# 3. Levantar
docker compose up --build dns-api dns-interceptor

# 4. Probar (sin -port, usa el 53 estándar)
nslookup single.test.local 127.0.0.1
nslookup github.com 127.0.0.1

# 5. Al terminar
docker compose down
sudo systemctl start systemd-resolved
```

### Comparativa de los tres modos

| | kind-cluster-demo.yaml | kind-cluster.yaml | Docker Compose |
|---|---|---|---|
| Puerto DNS en el host | **53** | 30053 | **53** |
| `nslookup` sin flags | Sí | No (requiere `-port=30053`) | Sí |
| `resolv.conf` funciona | Sí | No | Sí |
| Requiere parar systemd-resolved | Sí | No | Sí |
| Automatización con Helm | Sí | Sí | No |
| Método de entrega oficial | **Sí** | Solo si hay restricciones | No |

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
| `single.test.local` | single | 8.8.8.8 |
| `multi.test.local` | multi | 8.8.8.8, 1.1.1.1, 8.8.4.4 |
| `weight.test.local` | weight | 8.8.8.8 (70%), 1.1.1.1 (30%) |
| `geo.test.local` | geo | CR → 8.8.8.8, US → 1.1.1.1 |
| `roundtrip.test.local` | round-trip | 8.8.8.8, 1.1.1.1 |

Las IPs son servidores DNS públicos reales. El Health Checker las verifica via TCP puerto 53 y las marca como healthy automáticamente.

También carga entradas de IP-to-Country para que el tipo `geo` pueda determinar el país del cliente.

---

## 7. Probar cada tipo de registro DNS

Asegurate de que el cluster y los pods estén corriendo (sección 5) antes de continuar.

```bash
# single → siempre la misma IP
nslookup single.test.local 127.0.0.1
# Address: 8.8.8.8

# multi → round-robin (rota en cada consulta)
nslookup multi.test.local 127.0.0.1   # → 8.8.8.8
nslookup multi.test.local 127.0.0.1   # → 1.1.1.1
nslookup multi.test.local 127.0.0.1   # → 8.8.4.4

# weight → distribución probabilística (70/30)
nslookup weight.test.local 127.0.0.1  # → 8.8.8.8 (~70%) o 1.1.1.1 (~30%)

# geo → IP según país del cliente (10.244.x.x mapeado a CR)
nslookup geo.test.local 127.0.0.1     # → 8.8.8.8 (CR)

# round-trip → IP con menor latencia según Health Checker
nslookup roundtrip.test.local 127.0.0.1  # → 8.8.8.8 (menor latencia)

# dominio externo → forward a 8.8.8.8
nslookup github.com 127.0.0.1
# → 140.82.114.3
```

### Leer los logs del interceptor mientras probás

```bash
kubectl logs -n dns-p1 -l app=dns-interceptor -f
```

Verás en tiempo real qué decisión tomó el interceptor por cada consulta:

```
[query] 10.244.0.1 dominio=single.test.local
[local] single.test.local → 8.8.8.8 (tipo=single)

[query] 10.244.0.1 dominio=multi.test.local
[local] multi.test.local → 8.8.8.8 (tipo=multi)

[query] 10.244.0.1 dominio=geo.test.local
[geo]   cliente 10.244.0.1 → país=CR
[local] geo.test.local → 8.8.8.8 (tipo=geo)

[query] 10.244.0.1 dominio=github.com
[fwd]   github.com → 8.8.8.8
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

Lanza 20 consultas simultáneas. Verificar en los logs que distribuye entre las tres IPs equitativamente.

### Simular IP unhealthy

```bash
# Marcar IP como unhealthy
curl -X POST "http://localhost:30080/api/ip_health" -H "Content-Type: application/json" -d '{"ip":"8.8.8.8","checker_id":"test","healthy":false,"latency_ms":0}'

# single.test.local ahora reenvía a 8.8.8.8 porque la IP está unhealthy
nslookup single.test.local 127.0.0.1
```

Log esperado:

```
[query] 10.244.0.1 dominio=single.test.local
[fwd]   single.test.local → 8.8.8.8  ← reenvía porque IP unhealthy
```

Restaurar:

```bash
curl -X POST "http://localhost:30080/api/ip_health" -H "Content-Type: application/json" -d '{"ip":"8.8.8.8","checker_id":"test","healthy":true,"latency_ms":5}'
```

---

## 8. Integrar tu componente al sistema

### Verificar el Health Checker en el cluster

El Health Checker ya está implementado y habilitado en el chart. Para verificar que está funcionando:

```bash
# Ver logs del HC al arrancar
kubectl logs -n dns-p1 -l app=health-checker -f
# Esperado:
# [HC] registrando checker-k8s-1 en http://dns-api.dns-p1.svc.cluster.local:8080
# [HC] checker registrado OK
# [HC] ciclo: obteniendo registros...
# [HC] check TCP 10.0.0.1:80 → healthy=1 latencia=4ms
# [HC] resultados reportados. durmiendo 60s...

# Verificar que el checker está registrado en Firebase
curl "http://localhost:30080/api/checkers"
# {"checkers":[{"checker_id":"checker-k8s-1","lat":9.9281,"lon":-84.0907,"country":"CR","city":"San Jose"}]}

# Verificar que el HC está actualizando ip_health
curl "http://localhost:30080/api/ip_health?ip=10.0.0.1"
# {"healthy":true,"votes":{"checker-k8s-1":true},"latency_ms":{"checker-k8s-1":4.2}}
```

**Prueba de integración — round-trip con latencias reales:**

```bash
# 1. Asegurar que el HC corrió al menos un ciclo (ver logs)
# 2. Consultar un dominio round-trip
nslookup round-trip.test.local 127.0.0.1
# El interceptor usa la latencia medida por checker-k8s-1 para elegir la IP

# 3. Ver en los logs del interceptor la decisión
kubectl logs -n dns-p1 -l app=dns-interceptor --since=2m | grep round-trip
# [round-trip] cliente 10.244.0.1 → país=CR
# [local] round-trip.test.local → 10.0.0.8 (tipo=round-trip)
```

**Prueba unitaria del Health Checker:**

```bash
docker build --target builder -t health-checker:test ./health-checker
docker run --rm health-checker:test sh -c \
  "cmake --build build --target checker_tests -j\$(nproc) 2>/dev/null && ./build/tests/checker_tests"
# Esperado: 6 Tests 0 Failures 0 Ignored OK
```

**Ajustar configuración del HC (opcional):**

El archivo `P1/redes-p1/charts/health-checker/values.yaml` tiene los parámetros configurables. Para aplicar cambios:

```bash
helm upgrade redes-p1 redes-p1/ \
  --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" \
  --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8" \
  --set "health-checker.env.HEALTH_CHECK_INTERVAL=30"
```

### Para el compañero de la DNS UI

Tu frontend necesita apuntar al DNS API para hacer los CRUD de registros.

La URL del DNS API desde dentro del cluster es `http://dns-api.dns-p1.svc.cluster.local:8080`. Desde tu máquina es `http://localhost:30080`.

Los endpoints disponibles para la UI están en la sección [9. Referencia completa de endpoints](#9-referencia-completa-de-endpoints).

**Para habilitar tu subchart en K8s:**

```bash
docker build -t dns-ui:latest ./dns-ui/
kind load docker-image dns-ui:latest --name redes-p1
helm upgrade redes-p1 redes-p1/ --set "dns-api.env.FIREBASE_PROJECT_ID=dns-p1-redes" --set "dns-api.env.FIREBASE_API_KEY=AIzaSyCDMBWm2uqzpsA4KiIBSJcrwSnOtFzDuo8" --set dns-ui.enabled=true --set dns-ui.image.repository=dns-ui:latest
```

---

## 9. Referencia completa de endpoints

### Interceptor (necesitás estos para el Health Checker y la UI indirectamente)

#### Verificar si un dominio existe

```
GET /api/exists?domain=<dominio>
```

```bash
curl "http://localhost:30080/api/exists?domain=single.test.local"
# {"exists":true}

curl "http://localhost:30080/api/exists?domain=no-existe.com"
# {"exists":false}
```

#### Obtener el registro completo de un dominio

```
GET /api/record?domain=<dominio>
```

```bash
curl "http://localhost:30080/api/record?domain=single.test.local"
# {"type":"single","ip":"10.0.0.1","ips":null,"weighted_ips":null,"geo_ips":null}

curl "http://localhost:30080/api/record?domain=multi.test.local"
# {"type":"multi","ips":["10.0.0.2","10.0.0.3","10.0.0.4"],...}

curl "http://localhost:30080/api/record?domain=weight.test.local"
# {"type":"weight","weighted_ips":[{"ip":"10.0.0.5","weight":70},{"ip":"10.0.0.6","weight":30}],...}

curl "http://localhost:30080/api/record?domain=geo.test.local"
# {"type":"geo","geo_ips":[{"country":"CR","ips":["10.0.1.1","10.0.1.2"]},{"country":"US","ips":["10.0.1.3"]}],...}
```

#### Verificar si una IP está healthy

```
GET /api/ip_health?ip=<ip>
```

```bash
curl "http://localhost:30080/api/ip_health?ip=10.0.0.1"
# {"healthy":true}

# Si no hay registro para la IP, devuelve healthy:true por defecto
curl "http://localhost:30080/api/ip_health?ip=99.99.99.99"
# {"healthy":true}
```

#### Reenviar paquete DNS binario a 8.8.8.8

```
POST /api/dns_resolver
Body: {"data": "<paquete DNS binario en BASE64>"}
```

```bash
curl -X POST http://localhost:30080/api/dns_resolver \
  -H "Content-Type: application/json" \
  -d '{"data":"AAABAAABAAAAAAAGZ29vZ2xlA2NvbQAAAQAB"}'
# {"data":"<respuesta en BASE64>"}
```

#### Lookup IP a País

```
GET /api/ip_to_country/lookup?ip=<ip>
```

```bash
curl "http://localhost:30080/api/ip_to_country/lookup?ip=10.0.0.5"
# {"country":"CR"}

# Si no hay registro para esa IP
curl "http://localhost:30080/api/ip_to_country/lookup?ip=8.8.8.8"
# {"country":""}
```

---

### Para el Health Checker

#### Reportar resultado de health check

```
POST /api/ip_health
```

```bash
curl -X POST http://localhost:30080/api/ip_health \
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
curl -X POST http://localhost:30080/api/checkers \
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

#### Listar todos los checkers registrados

```
GET /api/checkers
```

```bash
curl "http://localhost:30080/api/checkers"
# {"checkers":[{"checker_id":"checker-k8s-1","lat":9.9281,"lon":-84.0907,"country":"CR","city":"San Jose"}]}
```

Usado por el DNS Interceptor para el tipo `round-trip`: encuentra el checker más cercano al cliente (por país) y consulta la latencia que ese checker midió para cada IP candidata.

---

### Para la UI — CRUD de registros DNS

#### Listar todos los registros

```bash
curl "http://localhost:30080/api/records"
# {"records":{"single.test.local":{"type":"single","ip":"10.0.0.1"},...}}
```

#### Crear un registro

Todos los tipos aceptan el campo opcional `health_check` que define cómo el Health Checker debe probar las IPs del registro. El campo tiene dos variantes:

**TCP:** solo verifica que se puede establecer una conexión.
```json
"health_check": {"type":"tcp","interval":30,"timeout":5,"retries":3}
```

**HTTP:** verifica que el path responde con uno de los códigos esperados.
```json
"health_check": {"type":"http","interval":30,"timeout":5,"retries":3,"path":"/health","expected_codes":[200,204]}
```

Ejemplos completos:

```bash
# single con health check HTTP
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"mi-sitio.local","type":"single","ip":"10.1.0.1","health_check":{"type":"http","interval":30,"timeout":5,"retries":3,"path":"/health","expected_codes":[200]}}'
# {"ok":true,"domain":"mi-sitio.local"}  — HTTP 201

# single sin health check (campo omitido)
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"mi-sitio.local","type":"single","ip":"10.1.0.1"}'

# multi con health check TCP
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"multi.local","type":"multi","ips":["10.1.0.1","10.1.0.2","10.1.0.3"],"health_check":{"type":"tcp","interval":30,"timeout":5,"retries":3}}'

# weight
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"w.local","type":"weight","weighted_ips":[{"ip":"10.1.0.1","weight":70},{"ip":"10.1.0.2","weight":30}],"health_check":{"type":"tcp","interval":60,"timeout":5,"retries":2}}'

# geo
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"geo.local","type":"geo","geo_ips":[{"country":"CR","ips":["10.1.0.1"]},{"country":"US","ips":["10.1.0.2"]}],"health_check":{"type":"http","interval":30,"timeout":5,"retries":3,"path":"/ping","expected_codes":[200]}}'

# round-trip
curl -X POST http://localhost:30080/api/records \
  -H "Content-Type: application/json" \
  -d '{"domain":"rt.local","type":"round-trip","ips":["10.1.0.1","10.1.0.2","10.1.0.3"],"health_check":{"type":"tcp","interval":15,"timeout":3,"retries":2}}'
```

#### Actualizar un registro

```bash
curl -X PUT http://localhost:30080/api/records/mi-sitio.local \
  -H "Content-Type: application/json" \
  -d '{"type":"single","ip":"10.1.0.99"}'
# {"ok":true}
```

#### Eliminar un registro

```bash
curl -X DELETE http://localhost:30080/api/records/mi-sitio.local
# {"ok":true}
```

---

### Para la UI — CRUD de IP to Country

#### Listar todas las entradas

```bash
curl "http://localhost:30080/api/ip_to_country"
# {"entries":[{"cidr":"10.0.0.0/8","country":"CR","lat":9.93,"lon":-84.09},...]}
```

#### Crear una entrada

```bash
curl -X POST http://localhost:30080/api/ip_to_country \
  -H "Content-Type: application/json" \
  -d '{"cidr":"192.168.1.0/24","country":"MX","lat":19.43,"lon":-99.13}'
# {"ok":true}  — HTTP 201
```

#### Actualizar / Eliminar

**Importante:** en la URL el `/` del CIDR se reemplaza con `~` para evitar problemas con el path de la URL.

```bash
# Actualizar
curl -X PUT http://localhost:30080/api/ip_to_country/192.168.1.0~24 \
  -H "Content-Type: application/json" \
  -d '{"country":"MX","lat":20.0,"lon":-100.0}'

# Eliminar
curl -X DELETE http://localhost:30080/api/ip_to_country/192.168.1.0~24
```

---

### Health del servidor

```bash
curl http://localhost:30080/health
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

Este error NO debe aparecer en nuestra solución con kind, porque el interceptor escucha en el puerto 5353 internamente y el NodePort 30053 lo expone al exterior.

Si aparece de todas formas, significa que el pod se está configurando mal. Verificar:

```bash
kubectl describe pod -n dns-p1 -l app=dns-interceptor
# Buscar en "Environment": INTERCEPTOR_PORT debe ser "5353", no "53"
```

Si `systemd-resolved` interfiere con pruebas fuera de Docker, detenerlo temporalmente:

```bash
sudo systemctl stop systemd-resolved
# Al terminar las pruebas:
sudo systemctl start systemd-resolved
```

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
2. **DNS API no puede conectarse a Firebase:** revisar logs con `kubectl logs -n dns-p1 -l app=dns-api`.
3. **Interceptor no puede conectarse al DNS API:** revisar variable `DNS_API_URL`.

Diagnóstico rápido:

```bash
# Verificar que el DNS API puede consultar Firebase
curl "http://localhost:30080/api/exists?domain=single.test.local"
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

### ¿Por qué el interceptor usa NodePort en lugar de `hostNetwork: true`?

El interceptor escucha en el puerto 5353 internamente (`INTERCEPTOR_PORT=5353`). Un Service de tipo NodePort mapea ese puerto al 30053 en el nodo kind. Para la demo oficial, `kind-cluster-demo.yaml` mapea el puerto 53 del host al NodePort 30053, de modo que `nslookup single.test.local 127.0.0.1` funciona sin flags adicionales.

No usamos `hostNetwork: true` porque eso haría que el pod comparta la red del nodo real, y el puerto 53 en el nodo está ocupado por CoreDNS (el DNS interno del cluster). Con NodePort en el 30053 evitamos ese conflicto por completo y el setup es más limpio: no necesitamos privilegios especiales de red ni deshabilitar CoreDNS.

### ¿Por qué el `.env` está en el repo?

Para facilitar el trabajo del equipo en este proyecto académico. En un proyecto real, las credenciales NUNCA van en el repositorio — se usarían Kubernetes Secrets o un vault de credenciales.

### ¿Por qué el DNS API tiene un cliente UDP propio para reenviar a 8.8.8.8?

El interceptor no hace UDP hacia 8.8.8.8 directamente porque:
1. Mantiene la arquitectura limpia: el interceptor solo habla HTTP con el API.
2. El API puede cachear, hacer retry, o cambiar el upstream DNS sin tocar el interceptor.
3. El interceptor no necesita manejar dos protocolos (UDP cliente + UDP servidor).

### ¿Por qué el Helm chart tiene `enabled: false` para dns-ui?

Para que el chart padre sea completo desde el inicio. Cuando el compañero de la DNS UI termine su componente, solo necesita cambiar `dns-ui.enabled: true` y apuntar a su imagen. El Health Checker ya está habilitado con `enabled: true` en `values.yaml` ya que su implementación está completa.

### ¿Cómo funciona el round-trip con el Health Checker?

El DNS Interceptor, al recibir una query para un dominio `round-trip`:
1. Hace `GET /api/ip_to_country/lookup?ip=<client_ip>` para obtener el país del cliente.
2. Hace `GET /api/checkers` para obtener todos los Health Checkers registrados.
3. Encuentra el checker cuyo `country` coincide con el del cliente (o el primero disponible si no hay match).
4. Para cada IP candidata del registro, hace `GET /api/ip_health?ip=<ip>` y extrae la latencia medida por ese checker.
5. Devuelve la IP con la menor latencia desde ese checker geográfico.

Si el Health Checker aún no ha corrido (sin datos de latencia), el interceptor devuelve la primera IP healthy como fallback.

### ¿Qué hace el Health Checker con basic_auth en los registros HTTP?

Si el campo `health_check` de un registro incluye `"basic_auth": {"username": "u", "password": "p"}`, el HC usa `CURLOPT_USERPWD` de libcurl para enviar autenticación básica en el GET HTTP. Si el campo está ausente, no se envía autenticación.
