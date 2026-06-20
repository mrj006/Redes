# Tarea Corta 2 — Calculadora de Subredes IPv4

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
3. [Protocolo y primitivas](#3-protocolo-y-primitivas)
4. [Estructura del código](#4-estructura-del-código)
5. [Ejecución](#5-ejecución)
6. [Pruebas reproducibles](#6-pruebas-reproducibles)
7. [Estado de funcionalidades](#7-estado-de-funcionalidades)
8. [Recomendaciones](#8-recomendaciones)
9. [Conclusiones](#9-conclusiones)
10. [Anexos](#10-anexos)

---

## 1. Introducción

Esta tarea implementa una calculadora de subredes IPv4 expuesta como un
servidor TCP escrito en Rust. El servidor escucha en el puerto `9666` y
atiende un conjunto de primitivas de texto que un cliente envía por la
conexión: cálculo de dirección de broadcast, número de red, rango de hosts,
máscara/prefijo, cantidad de hosts, clase de una dirección y generación de
subredes aleatorias. Además mantiene una tabla de rutas en memoria sobre la
que operan tres primitivas adicionales (`SET ROUTE`, `DEL ROUTE` y
`ROUTE IP`) que resuelven el enrutamiento de una dirección por coincidencia
de prefijo más largo.

El cliente esperado es el comando `telnet`: no se implementa cliente propio.
Cada conexión transporta una única primitiva; el servidor responde con el
resultado en texto plano y cierra la conexión.

**Objetivo general:** practicar el uso de sockets TCP, operadores a nivel de
bits y el lenguaje Rust, definiendo un protocolo de texto simple entre
cliente y servidor.

---

## 2. Arquitectura

El sistema es un único binario Rust asíncrono (Tokio). No hay base de datos
ni servicios externos: todo el estado vive en memoria del proceso.

```mermaid
flowchart TB
    cliente(["Cliente\ntelnet / nc"])

    subgraph servidor["Servidor TCP (Rust · Tokio · puerto 9666)"]
        listener["start_server\nTcpListener.accept()"]
        handler["handle_requests\nlee 1 línea, responde, cierra"]
        dispatch["handle_route\ndispatcher por patrón wildcard"]

        subgraph subnet["Módulo subnet"]
            calc["Primitivas de cálculo\nbroadcast, network, hosts,\nmask, class, random"]
            rutas["Primitivas de rutas\nSET / DEL / ROUTE IP"]
        end

        tabla[("ROUTES\nHashMap global\nMutex + LazyLock")]
    end

    cliente -- "TCP: 1 línea de texto" --> listener
    listener --> handler
    handler --> dispatch
    dispatch --> calc
    dispatch --> rutas
    rutas <--> tabla
    handler -- "respuesta en texto plano" --> cliente
```

**Flujo de una petición típica:**

1. El cliente abre una conexión TCP al puerto `9666` y envía una línea, por
   ejemplo `GET BROADCAST IP 10.8.2.5 MASK /29`.
2. `start_server` acepta la conexión y lanza una tarea Tokio
   (`tokio::spawn`) por cada cliente, de modo que varias conexiones se
   atienden de forma concurrente.
3. `handle_requests` lee **una sola línea**, le aplica `trim()` y la pasa a
   `handle_route`.
4. `handle_route` compara la línea contra los patrones soportados (crate
   `wildcard`, sin distinción de mayúsculas/minúsculas) y extrae los
   parámetros marcados con `*`.
5. El handler correspondiente convierte IP y máscara a enteros de 32 bits,
   realiza el cálculo con operadores a nivel de bits y construye la
   respuesta en texto.
6. El servidor escribe la respuesta y cierra la conexión.

Las primitivas de rutas comparten una tabla global `ROUTES`
(`HashMap<String, Route>`) protegida por un `Mutex` e inicializada con
`LazyLock`. Por ser estática al proceso, la tabla persiste entre conexiones:
una ruta agregada en una conexión sigue disponible en la siguiente, hasta
que el proceso termina.

---

## 3. Protocolo y primitivas

El protocolo es de texto, una línea por petición. Las palabras clave no
distinguen mayúsculas de minúsculas. La máscara se acepta en notación CIDR
(`/24`) o en notación decimal con puntos (`255.255.255.0`).

### 3.1 GET BROADCAST — dirección de broadcast

```
GET BROADCAST IP {ip} MASK {máscara}
```

| Ejemplo | Respuesta |
|---|---|
| `GET BROADCAST IP 10.8.2.5 MASK /29` | `10.8.2.7` |
| `GET BROADCAST IP 172.16.0.56 MASK 255.255.255.128` | `172.16.0.127` |

Cálculo: `broadcast = (ip & máscara) | ~máscara`.

### 3.2 GET NETWORK NUMBER — número de red

```
GET NETWORK NUMBER IP {ip} MASK {máscara}
```

| Ejemplo | Respuesta |
|---|---|
| `GET NETWORK NUMBER IP 10.8.2.5 MASK /29` | `10.8.2.0` |
| `GET NETWORK NUMBER IP 172.16.0.56 MASK 255.255.255.128` | `172.16.0.0` |

Cálculo: `red = ip & máscara`.

### 3.3 GET HOSTS RANGE — rango de hosts utilizables

```
GET HOSTS RANGE IP {ip} MASK {máscara}
```

| Ejemplo | Respuesta |
|---|---|
| `GET HOSTS RANGE IP 10.8.2.5 MASK /29` | `10.8.2.{1-6}` |
| `GET HOSTS RANGE IP 172.16.0.56 MASK 255.255.255.128` | `172.16.0.{1-126}` |

Casos límite: `/32` devuelve la propia IP; `/31` devuelve "No usable hosts
in this subnet!".

### 3.4 GET NETMASK — máscara o prefijo CIDR

```
GET NETMASK MASK {máscara}
```

| Ejemplo | Respuesta |
|---|---|
| `GET NETMASK MASK /27` | `255.255.255.224` |
| `GET NETMASK MASK 255.255.255.0` | `/24` |

Si la entrada es CIDR devuelve notación decimal; si es decimal devuelve
CIDR.

### 3.5 GET HOSTS COUNT — cantidad de hosts utilizables

```
GET HOSTS COUNT MASK {máscara}
```

| Ejemplo | Respuesta |
|---|---|
| `GET HOSTS COUNT MASK /29` | `6` |
| `GET HOSTS COUNT MASK 255.255.255.128` | `126` |

Cálculo: `(~máscara + 1) - 2`. `/32` devuelve `1`; `/31` devuelve "No usable
hosts in this subnet!".

### 3.6 GET IP CLASS — clase de una dirección

```
GET IP CLASS {ip}
```

| Ejemplo | Respuesta |
|---|---|
| `GET IP CLASS 10.8.2.5` | `Clase A` |

Rangos por primer octeto: A `0–127`, B `128–191`, C `192–223`, D `224–239`,
E `240–255`.

### 3.7 GET RANDOM SUBNETS — generación de subredes aleatorias

```
GET RANDOM SUBNETS NETWORK NUMBER {red} MASK {máscara} NUMBER {n} SIZE {máscara_subred}
```

Ejemplo:

```
GET RANDOM SUBNETS NETWORK NUMBER 10.0.0.0 MASK /8 NUMBER 3 SIZE /24
```

Puede retornar (una subred por línea):

```
10.20.10.0/24
10.33.11.0/24
10.42.13.0/24
```

Valida que la máscara de subred sea más larga que la original y que la
cantidad solicitada no exceda el máximo posible. Rechaza redes que no se
pueden subnetear (`/30`, `/31`, `/32`).

### 3.8 SET ROUTE — agregar ruta

```
SET ROUTE {nombre} NETWORK NUMBER {red} MASK {máscara} PRIORITY {n}
```

| Ejemplo | Respuesta |
|---|---|
| `SET ROUTE myroute NETWORK NUMBER 192.168.1.0 MASK /24 PRIORITY 10` | `Route myroute set: 192.168.1.0/24 priority 10` |

La red se normaliza con `red & máscara` antes de almacenarse. El nombre es
la clave única: si ya existe, se rechaza con `Route name '<nombre>' already
exists!`.

### 3.9 DEL ROUTE — eliminar ruta

```
DEL ROUTE {nombre}
```

| Ejemplo | Respuesta |
|---|---|
| `DEL ROUTE myroute` | `Route myroute deleted` |
| `DEL ROUTE inexistente` | `Route name 'inexistente' not found!` |

### 3.10 ROUTE IP — enrutar una dirección

```
ROUTE IP {ip} DEBUG {true/false}
```

El parámetro `DEBUG` es opcional; su valor por defecto es `false`.

| Ejemplo | Respuesta |
|---|---|
| `ROUTE IP 10.5.0.7` | `specific` (nombre de la ruta) |
| `ROUTE IP 8.8.8.8` | `No matching route!` |

Selección: entre todas las rutas cuyo `(ip & máscara) == red` gana la de
**prefijo más largo**; ante empate de prefijo, gana la de **menor valor de
prioridad** (convención tipo métrica: menor = más preferida). Con
`DEBUG true` se imprime, además del nombre elegido, la lista de candidatos y
el criterio de selección.

---

## 4. Estructura del código

```
T2/server/
├── Cargo.toml            # dependencias: tokio, wildcard, parking_lot, rand, chrono, envie
├── Dockerfile            # imagen del servidor
└── src/
    ├── main.rs           # punto de entrada: lee PORT, arranca el servidor
    ├── server/
    │   ├── server.rs     # start_server, handle_requests (sockets TCP)
    │   └── routes.rs     # handle_route: dispatcher por patrón wildcard
    ├── subnet/
    │   ├── utils.rs      # parseo IP/máscara ↔ bits (reutilizado por todos)
    │   ├── broadcast.rs  # GET BROADCAST
    │   ├── network.rs    # GET NETWORK NUMBER
    │   ├── hosts.rs      # GET HOSTS RANGE / GET HOSTS COUNT
    │   ├── mask.rs       # GET NETMASK
    │   ├── class.rs      # GET IP CLASS
    │   ├── random.rs     # GET RANDOM SUBNETS
    │   └── route.rs      # Route, tabla ROUTES y SET/DEL/ROUTE IP
    ├── env/env.rs        # lectura de variables de entorno (singleton)
    ├── models/env.rs     # carga del archivo .env
    └── errors/           # helpers de error y logging
```

Cada primitiva de cálculo vive en su propio archivo con la firma
`handle_*_request(values: Vec<&[u8]>) -> String`, decodifica sus parámetros,
convierte a bits con los helpers de `utils.rs` y devuelve el resultado o un
mensaje de error en texto. Las primitivas de rutas siguen la misma firma y
comparten la tabla `ROUTES`.

---

## 5. Ejecución

### 5.1 Prerrequisitos

- Rust (edición 2024) y `cargo`.
- `telnet` o `nc` como cliente.

### 5.2 Local (cargo)

```bash
cd T2/server
cargo run
```

Log de inicio esperado:

```
<timestamp>  I  Listening on port 9666
```

El puerto se puede cambiar con la variable de entorno `PORT`
(por defecto `9666`).

### 5.3 Docker

```bash
cd T2/server
docker build -t redes-t2 .
docker run --rm -p 9666:9666 redes-t2
```

### 5.4 Kubernetes / Helm

El chart de Helm se encuentra en `T2/helm/redes-t2/`. Estructura:

```
T2/helm/redes-t2/
├── Chart.yaml
├── values.yaml
└── templates/
    ├── _helpers.tpl
    ├── deployment.yaml
    └── service.yaml
```

**Prerrequisitos:** `docker`, `kind`, `helm` y `kubectl` instalados.
Los siguientes comandos se ejecutan desde el directorio `T2/`.

```bash
# 0. Iniciar Docker (necesario en WSL)
sudo service docker start

# 1. Crear el clúster kind (solo la primera vez)
kind create cluster --name redes-t2

# 2. Construir la imagen Docker
docker build -t redes-t2:latest server/

# 3. Cargar la imagen en el clúster kind
kind load docker-image redes-t2:latest --name redes-t2

# 4. Instalar el chart (primera vez)
helm install redes-t2 helm/redes-t2/

# Para actualizar una instalación existente:
helm upgrade --install redes-t2 helm/redes-t2/

# 5. Verificar que el pod está corriendo
kubectl get pods -l app.kubernetes.io/name=redes-t2

# 6. Reenviar el puerto y probar
kubectl port-forward svc/redes-t2 9666:9666 &
printf 'GET BROADCAST IP 10.8.2.5 MASK /29\n' | nc -q1 localhost 9666
# Esperado: 10.8.2.7
```

---

## 6. Pruebas reproducibles

Las pruebas usan `telnet` o `nc` como cliente. El servidor lee **una línea por
conexión**, responde y cierra; por eso cada comando es una nueva conexión.

Arrancar el servidor en una terminal (`cargo run` en `T2/server`) y ejecutar
las pruebas en otra. Las pruebas de rutas (P8–P12) deben correrse contra el
**mismo** proceso en orden, porque la tabla de rutas vive en memoria.

Convención de nombres de capturas: `imgs/test-pNN-descripcion.png`.

---

### P1 — GET BROADCAST

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) |
| **Tipo** | Funcional |
| **Precondición** | Servidor corriendo (`cargo run` en `T2/server`); `nc` disponible |

**Comando:**
```bash
printf 'GET BROADCAST IP 10.8.2.5 MASK /29\n' | nc -q1 localhost 9666
```

**Resultado esperado:** `10.8.2.7` — dirección de broadcast de la red `10.8.2.0/29`.

**Captura:**

![GET BROADCAST IP 10.8.2.5 MASK /29 devuelve 10.8.2.7](imgs/test-p01-broadcast.png)

---

### P2 — GET NETWORK NUMBER

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) |
| **Tipo** | Funcional |
| **Precondición** | Servidor corriendo (`cargo run` en `T2/server`); `nc` disponible |

**Comando:**
```bash
printf 'GET NETWORK NUMBER IP 172.16.0.56 MASK 255.255.255.128\n' | nc -q1 localhost 9666
```

**Resultado esperado:** `172.16.0.0` — número de red calculado con `ip & máscara`, aceptando máscara en notación decimal.

**Captura:**

![GET NETWORK NUMBER con máscara decimal devuelve 172.16.0.0](imgs/test-p02-network-number.png)

---

### P3 — GET HOSTS RANGE

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) |
| **Tipo** | Funcional |
| **Precondición** | Servidor corriendo (`cargo run` en `T2/server`); `nc` disponible |

**Comando:**
```bash
printf 'GET HOSTS RANGE IP 10.8.2.5 MASK /29\n' | nc -q1 localhost 9666
```

**Resultado esperado:** `10.8.2.{1-6}` — rango de hosts utilizables de la subred `/29` (6 hosts) en formato compacto.

**Captura:**

![GET HOSTS RANGE IP 10.8.2.5 MASK /29 devuelve el rango de hosts](imgs/test-p03-hosts-range.png)


---

### P4 — GET NETMASK (ambos sentidos)

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) |
| **Tipo** | Funcional |
| **Precondición** | Servidor corriendo (`cargo run` en `T2/server`); `nc` disponible |

**Comandos:**
```bash
printf 'GET NETMASK MASK /27\n' | nc -q1 localhost 9666           # CIDR -> decimal
printf 'GET NETMASK MASK 255.255.255.0\n' | nc -q1 localhost 9666  # decimal -> CIDR
```

**Resultado esperado:** primer comando devuelve `255.255.255.224`; segundo comando devuelve `/24`. La conversión es bidireccional.

**Captura:**

![GET NETMASK convierte /27 a 255.255.255.224 y 255.255.255.0 a /24](imgs/test-p04-netmask.png)


---

### P5 — GET HOSTS COUNT

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) |
| **Tipo** | Funcional |
| **Precondición** | Servidor corriendo (`cargo run` en `T2/server`); `nc` disponible |

**Comando:**
```bash
printf 'GET HOSTS COUNT MASK /29\n' | nc -q1 localhost 9666
```

**Resultado esperado:** `6` — cantidad de hosts utilizables en una `/29` (8 direcciones totales − 2 reservadas).

**Captura:**

![GET HOSTS COUNT MASK /29 devuelve 6](imgs/test-p05-hosts-count.png)

---

### P6 — GET IP CLASS

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) |
| **Tipo** | Funcional |
| **Precondición** | Servidor corriendo (`cargo run` en `T2/server`); `nc` disponible |

**Comando:**
```bash
printf 'GET IP CLASS 10.8.2.5\n' | nc -q1 localhost 9666
```

**Resultado esperado:** `Clase A` — la dirección `10.x.x.x` pertenece a la Clase A (primer octeto 0–127).

**Captura:**

![GET IP CLASS 10.8.2.5 devuelve A](imgs/test-p06-ip-class.png)

---

### P7 — GET RANDOM SUBNETS

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) |
| **Tipo** | Funcional |
| **Precondición** | Servidor corriendo (`cargo run` en `T2/server`); `nc` disponible |

**Comando:**
```bash
printf 'GET RANDOM SUBNETS NETWORK NUMBER 10.0.0.0 MASK /8 NUMBER 3 SIZE /24\n' | nc -q1 localhost 9666
```

**Resultado esperado:** 3 subredes `/24` aleatorias y no solapadas dentro de `10.0.0.0/8`, una por línea en formato `X.X.X.X/24`. Las direcciones específicas varían en cada ejecución.

**Captura:**

![GET RANDOM SUBNETS genera 3 subredes /24 aleatorias dentro de 10.0.0.0/8](imgs/test-p07-random-subnets.png)

---

### Configuración previa para pruebas de rutas (P8–P12)

Las pruebas P8–P12 modifican la tabla de rutas en memoria. Deben ejecutarse
en orden y contra el **mismo proceso** del servidor. Si el servidor se
reinicia entre pruebas, la tabla se vacía y los resultados pueden diferir.

---

### P8 — SET ROUTE y rechazo de nombre duplicado

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) — primitiva `SET ROUTE` |
| **Tipo** | Funcional |
| **Precondición** | Servidor corriendo (`cargo run` en `T2/server`); tabla de rutas vacía (proceso recién iniciado) |

**Comandos:**
```bash
printf 'SET ROUTE broad NETWORK NUMBER 10.0.0.0 MASK /8 PRIORITY 10\n' | nc -q1 localhost 9666
printf 'SET ROUTE specific NETWORK NUMBER 10.5.0.0 MASK /16 PRIORITY 10\n' | nc -q1 localhost 9666
printf 'SET ROUTE broad NETWORK NUMBER 1.1.1.1 MASK /24 PRIORITY 1\n' | nc -q1 localhost 9666
```

**Resultado esperado:** los dos primeros comandos responden `Route broad set: 10.0.0.0/8 priority 10` y `Route specific set: 10.5.0.0/16 priority 10` respectivamente. El tercer comando devuelve `Route name 'broad' already exists!` al intentar reutilizar un nombre ya registrado.

**Captura:**


![SET ROUTE agrega broad](imgs/test-p08-1-set-route.png)
![SET ROUTE agrega specific](imgs/test-p08-2-set-route.png)
![SET ROUTE nombre duplicado es rechazado](imgs/test-p08-3-set-route.png)

---

### P9 — ROUTE IP: selección por prefijo más largo

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) — primitiva `ROUTE IP` |
| **Tipo** | Funcional |
| **Precondición** | Rutas `broad` (`10.0.0.0/8`) y `specific` (`10.5.0.0/16`) cargadas (ejecutar P8 antes) |

**Comandos:**
```bash
printf 'ROUTE IP 10.5.0.7\n' | nc -q1 localhost 9666   # /16 es más específico que /8
printf 'ROUTE IP 10.9.0.1\n' | nc -q1 localhost 9666   # solo /8 coincide
```

**Resultado esperado:** primer comando devuelve `specific` (la ruta `/16` gana sobre la `/8` por prefijo más largo). Segundo comando devuelve `broad` (única ruta que cubre `10.9.x.x`).

**Captura:**



![ROUTE IP elige specific para 10.5.0.7](imgs/test-p09-1-route-longest-prefix.png)
![ROUTE IP elige broad para 10.9.0.1](imgs/test-p09-2-route-longest-prefix.png)
---

### P10 — ROUTE IP: desempate por prioridad

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) — primitiva `ROUTE IP` |
| **Tipo** | Funcional |
| **Precondición** | Rutas `broad` y `specific` cargadas (P8 ejecutado) |

**Comandos:**
```bash
printf 'SET ROUTE tie_hi NETWORK NUMBER 192.168.0.0 MASK /16 PRIORITY 9\n' | nc -q1 localhost 9666
printf 'SET ROUTE tie_lo NETWORK NUMBER 192.168.0.0 MASK /16 PRIORITY 2\n' | nc -q1 localhost 9666
printf 'ROUTE IP 192.168.5.5\n' | nc -q1 localhost 9666
```

**Resultado esperado:** `tie_lo` — ambas rutas tienen el mismo prefijo `/16` y cubren `192.168.5.5`; gana la de menor valor de prioridad (2 < 9), siguiendo la convención tipo métrica.

**Captura:**

![ROUTE IP 192.168.5.5 elige tie_lo por tener prioridad menor (2 vs 9) - 1](imgs/test-p10-1-route-priority.png)
![ROUTE IP 192.168.5.5 elige tie_lo por tener prioridad menor (2 vs 9) - 2](imgs/test-p10-2-route-priority.png)
![ROUTE IP 192.168.5.5 elige tie_lo por tener prioridad menor (2 vs 9) - 3](imgs/test-p10-3-route-priority.png)

---

### P11 — ROUTE IP con DEBUG y sin coincidencia

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) — primitiva `ROUTE IP` con `DEBUG true` |
| **Tipo** | Funcional |
| **Precondición** | Rutas `broad`, `specific`, `tie_hi` y `tie_lo` cargadas (P8 y P10 ejecutados) |

**Comandos:**
```bash
printf 'ROUTE IP 10.5.0.7 DEBUG true\n' | nc -q1 localhost 9666   # muestra candidatos y criterio
printf 'ROUTE IP 8.8.8.8\n' | nc -q1 localhost 9666               # sin coincidencia
```

**Resultado esperado:** primer comando imprime la lista de rutas candidatas, el criterio de selección (prefijo más largo, luego menor prioridad) y el nombre elegido (`specific`). Segundo comando devuelve `No matching route!` porque `8.8.8.8` no pertenece a ninguna red registrada.

**Captura:**

![ROUTE IP 10.5.0.7 DEBUG true muestra candidatos y elige specific; 8.8.8.8 no tiene ruta](imgs/test-p11-route-debug.png)


---

### P12 — DEL ROUTE y efecto en el enrutamiento

| Campo | Detalle |
|---|---|
| **Componente** | Servidor TCP (`T2/server/`) — primitiva `DEL ROUTE` |
| **Tipo** | Funcional |
| **Precondición** | Ruta `specific` cargada (P8 ejecutado) |

**Comandos:**
```bash
printf 'DEL ROUTE specific\n' | nc -q1 localhost 9666   # elimina la ruta
printf 'ROUTE IP 10.5.0.7\n' | nc -q1 localhost 9666    # ahora solo /8 coincide
printf 'DEL ROUTE specific\n' | nc -q1 localhost 9666   # intento de borrar ruta inexistente
```

**Resultado esperado:** primer comando devuelve `Route specific deleted`. Segundo comando devuelve `broad` (al no existir `specific`, la ruta `/8` es la más específica disponible). Tercer comando devuelve `Route name 'specific' not found!`.

**Captura:**

![DEL ROUTE elimina specific; ROUTE IP cae a broad; segundo DEL informa not found](imgs/test-p12-del-route.png)


---

### P13 — Pruebas unitarias (cargo test)

| Campo | Detalle |
|---|---|
| **Componente** | Servidor (`T2/server/`) |
| **Tipo** | Unitaria |
| **Precondición** | Rust y `cargo` instalados; no requiere servidor en ejecución |

**Comando:**
```bash
cd T2/server
cargo test
```

**Resultado esperado:** todas las pruebas unitarias pasan. Cubre el cargador de variables de entorno (`models/mod.rs`) y las primitivas de cálculo `broadcast`, `network`, `hosts_range`, `hosts_count`, `netmask`, `ip_class` y `random_subnets`, incluyendo casos límite (`/31`, `/32`, máscaras inválidas, conteo excesivo de subredes).

**Captura:**

![cargo test: prueba del env loader pasa; primitivas de cálculo y rutas pendientes](imgs/test-p13-unit-cargo-test.png)

---

## 7. Estado de funcionalidades

| Primitiva | Estado | Nota |
|---|---|---|
| `GET BROADCAST` | Funciona | — |
| `GET NETWORK NUMBER` | Funciona | — |
| `GET HOSTS RANGE` | Funciona | formato `red.{first-last}` |
| `GET NETMASK` | Funciona | — |
| `GET HOSTS COUNT` | Funciona | — |
| `GET IP CLASS` | Funciona | formato `Clase X` |
| `GET RANDOM SUBNETS` | Funciona | una subred por línea |
| `SET ROUTE` | Funciona | rechaza nombres duplicados |
| `DEL ROUTE` | Funciona | — |
| `ROUTE IP` | Funciona | prefijo más largo + prioridad + DEBUG |

| Entregable | Estado | Nota |
|---|---|---|
| Servidor TCP en Rust (puerto 9666) | Funciona | — |
| Validación de errores con mensajes útiles | Funciona | mensaje en texto por entrada inválida |
| Ejecución local (`cargo run`) | Funciona | — |
| Imagen Docker | Funciona | `Dockerfile` presente |
| Despliegue con Helm / Kubernetes | Funciona | chart en `T2/helm/redes-t2/` |
| Pruebas unitarias de primitivas | Funciona | broadcast, network, hosts, mask, class, random |
| Capturas de pantalla de pruebas | **Pendiente** | agregar imgs tras ejecutar las pruebas |

---

## 8. Recomendaciones

1. **Trabajar todas las direcciones y máscaras como un entero de 32 bits.**
   Convertir una sola vez en el borde (`utils.rs`) y operar con `&`, `|`,
   `<<` y `~` mantiene el cálculo simple y evita errores de octetos sueltos.
2. **Centralizar el parseo de IP y máscara en un solo módulo.** Reutilizar
   `parse_cidr_or_mask_to_bits` y `dotted_subnet_to_bits` en todas las
   primitivas evita duplicar validaciones y unifica los mensajes de error.
3. **Aceptar máscara en CIDR y en notación decimal desde el inicio.** El
   enunciado lo exige en casi todas las primitivas; resolverlo en el parser
   y no en cada handler reduce código repetido.
4. **Atender cada conexión en su propia tarea Tokio.** `tokio::spawn` por
   cliente da concurrencia sin hilos manuales y mantiene el servidor simple.
5. **Mantener el estado compartido detrás de un único `Mutex` global.** Para
   la tabla de rutas, `LazyLock<Arc<Mutex<HashMap>>>` es suficiente y evita
   condiciones de carrera entre conexiones concurrentes.
6. **Normalizar la red al insertar una ruta (`red & máscara`).** Almacenar
   la red canónica simplifica la comparación de `ROUTE IP` y hace la tabla
   más fácil de inspeccionar.
7. **Definir explícitamente el desempate de prioridad y documentarlo.** El
   enunciado no fija si gana el valor mayor o menor; se eligió "menor gana"
   (estilo métrica) y se dejó constancia para que el criterio sea verificable.
8. **Probar siempre los casos límite de máscara (`/30`, `/31`, `/32`).** Son
   los que más fácilmente producen restas que se desbordan o rangos vacíos;
   conviene cubrirlos con mensajes claros.
9. **Validar la entrada y devolver mensajes útiles, no pánicos.** Cada
   handler retorna un `String` de error en vez de abortar; así una petición
   malformada nunca tumba la conexión ni el proceso.
10. **Automatizar el despliegue con Helm desde temprano.** El enunciado
    penaliza con nota 0 la ausencia de automatización; conviene crear el
    chart en paralelo al código y no al final.
11. **Escribir pruebas unitarias por primitiva.** Los cálculos a nivel de
    bits son fáciles de equivocar; pruebas pequeñas por handler detectan
    regresiones sin necesidad de levantar el servidor.
12. **Documentar el protocolo con ejemplos de entrada y salida.** Como el
    cliente es `telnet`, una tabla de "comando → respuesta" es la mejor guía
    tanto para el usuario como para la revisión.

---

## 9. Conclusiones

1. **Un protocolo de texto de una línea por petición es suficiente y muy
   fácil de probar.** Con `telnet` o `nc` se verifica cada primitiva sin
   construir un cliente propio.
2. **Los operadores a nivel de bits resuelven todo el cálculo de subredes.**
   Broadcast, red, rango, conteo y subneteo se reducen a `&`, `|` y
   complemento sobre enteros de 32 bits.
3. **Separar una primitiva por archivo facilita el trabajo en equipo.** Cada
   integrante puede implementar y probar su handler sin chocar con los demás,
   porque comparten solo los helpers de `utils.rs`.
4. **El crate `wildcard` simplifica el dispatcher.** Patrones como
   `GET BROADCAST IP * MASK *` extraen los parámetros sin escribir un parser
   manual por comando.
5. **El estado compartido cambia el diseño respecto a las primitivas puras.**
   Las siete primitivas de cálculo son funciones sin estado; las tres de
   rutas obligan a introducir una tabla global protegida por `Mutex`.
6. **La tabla en memoria persiste entre conexiones pero no entre
   ejecuciones.** Es la consecuencia esperada de un estado `static` al
   proceso; quedó documentado para evitar confusiones en la revisión.
7. **La resolución por prefijo más largo es el corazón de `ROUTE IP`.**
   Replicar la regla real de los routers (más específico gana) hace que el
   comportamiento sea predecible y fácil de justificar.
8. **El desempate por prioridad solo importa cuando los prefijos son
   iguales.** Aislar esa decisión a un único `.cmp()` en el ordenamiento la
   hace trivial de ajustar si cambia el criterio.
9. **Devolver errores como texto, en lugar de abortar, hace al servidor
   robusto.** Entradas inválidas producen un mensaje y la siguiente petición
   funciona con normalidad.
10. **Tokio permite concurrencia sin complejidad.** El servidor atiende
    múltiples clientes simultáneos con `spawn` y `async/await`, sin manejo
    explícito de hilos ni locks finos.
11. **Quedan pendientes los entregables de automatización y pruebas.** El
    código de las primitivas está completo, pero faltan el chart de Helm y
    las pruebas unitarias por handler para cumplir el enunciado por completo.
12. **Documentar mientras se desarrolla evita perder contexto.** Registrar
    decisiones (formato de salida, criterio de prioridad, casos límite) a
    medida que se implementan facilita la entrega y la revisión final.

---

## 10. Anexos

### 10.1 Variables de entorno

| Variable | Default | Descripción |
|---|---|---|
| `PORT` | `9666` | Puerto TCP en el que escucha el servidor |

### 10.2 Problemas conocidos

| Problema | Causa | Solución |
|---|---|---|
| `telnet` muestra "Connection closed by foreign host" tras cada respuesta | El servidor lee una línea, responde y cierra (1 petición por conexión) | Comportamiento esperado; reconectar para la siguiente primitiva |
| `nc` no soporta `-q` | Variante de `netcat` sin esa bandera | Omitir `-q1`; el servidor cierra la conexión de todas formas |
| `GET IP CLASS` devuelve `Clase A` | Formato corregido | — |
| `GET HOSTS RANGE` devuelve `red.{1-N}` | Formato corregido | — |

### 10.3 Referencias

- PDF de enunciado: `Tareas_2026-01-IC7602-T2.pdf`
- Documentación de Rust: <https://doc.rust-lang.org/>
- Crate `tokio`: <https://docs.rs/tokio/>
- Crate `wildcard`: <https://docs.rs/wildcard/>
