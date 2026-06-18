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

| Ejemplo | Respuesta actual |
|---|---|
| `GET HOSTS RANGE IP 10.8.2.5 MASK /29` | `10.8.2.1 - 10.8.2.6` |
| `GET HOSTS RANGE IP 172.16.0.56 MASK 255.255.255.128` | `172.16.0.1 - 172.16.0.126` |

> **Desviación pendiente:** el enunciado pide el formato compacto
> `10.8.2.{1-6}`; la implementación actual devuelve `primero - último`. Ver
> sección 7.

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

| Ejemplo | Respuesta actual |
|---|---|
| `GET IP CLASS 10.8.2.5` | `A` |

> **Desviación pendiente:** el enunciado pide `Clase A`; la implementación
> actual devuelve solo `A`. Ver sección 7.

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

> **TODO:** crear el chart de Helm y los manifiestos de Kubernetes para
> automatizar el despliegue. Documentar aquí los comandos
> `helm install` / `helm upgrade` y la verificación una vez exista el chart.

---

## 6. Pruebas reproducibles

Las pruebas usan `telnet` como cliente. El servidor lee **una línea por
conexión**, responde y cierra; por eso cada paso es una nueva sesión de
`telnet localhost 9666` (o, de forma no interactiva,
`printf '<comando>\n' | nc -q1 localhost 9666`).

Arrancar el servidor en una terminal (`cargo run`) y ejecutar las pruebas en
otra. Las pruebas de rutas (P8–P12) deben correrse contra el **mismo**
proceso, porque la tabla vive en memoria.

> **Convención de capturas:** `imgs/test-pNN-descripcion.png`. **TODO:**
> agregar las capturas de pantalla de cada prueba.

### P1 — GET BROADCAST

```bash
printf 'GET BROADCAST IP 10.8.2.5 MASK /29\n' | nc -q1 localhost 9666
```

**Esperado:** `10.8.2.7`

### P2 — GET NETWORK NUMBER

```bash
printf 'GET NETWORK NUMBER IP 172.16.0.56 MASK 255.255.255.128\n' | nc -q1 localhost 9666
```

**Esperado:** `172.16.0.0`

### P3 — GET HOSTS RANGE

```bash
printf 'GET HOSTS RANGE IP 10.8.2.5 MASK /29\n' | nc -q1 localhost 9666
```

**Esperado:** `10.8.2.1 - 10.8.2.6`

### P4 — GET NETMASK (ambos sentidos)

```bash
printf 'GET NETMASK MASK /27\n' | nc -q1 localhost 9666          # -> 255.255.255.224
printf 'GET NETMASK MASK 255.255.255.0\n' | nc -q1 localhost 9666 # -> /24
```

### P5 — GET HOSTS COUNT

```bash
printf 'GET HOSTS COUNT MASK /29\n' | nc -q1 localhost 9666
```

**Esperado:** `6`

### P6 — GET IP CLASS

```bash
printf 'GET IP CLASS 10.8.2.5\n' | nc -q1 localhost 9666
```

**Esperado:** `A`

### P7 — GET RANDOM SUBNETS

```bash
printf 'GET RANDOM SUBNETS NETWORK NUMBER 10.0.0.0 MASK /8 NUMBER 3 SIZE /24\n' | nc -q1 localhost 9666
```

**Esperado:** 3 subredes `/24` aleatorias dentro de `10.0.0.0/8`, una por línea.

### P8 — SET ROUTE y nombre duplicado

```bash
printf 'SET ROUTE broad NETWORK NUMBER 10.0.0.0 MASK /8 PRIORITY 10\n' | nc -q1 localhost 9666
printf 'SET ROUTE specific NETWORK NUMBER 10.5.0.0 MASK /16 PRIORITY 10\n' | nc -q1 localhost 9666
printf 'SET ROUTE broad NETWORK NUMBER 1.1.1.1 MASK /24 PRIORITY 1\n' | nc -q1 localhost 9666
```

**Esperado:** las dos primeras confirman; la tercera devuelve
`Route name 'broad' already exists!`.

### P9 — ROUTE IP: prefijo más largo

```bash
printf 'ROUTE IP 10.5.0.7\n' | nc -q1 localhost 9666   # -> specific (/16 gana a /8)
printf 'ROUTE IP 10.9.0.1\n' | nc -q1 localhost 9666   # -> broad (solo /8 coincide)
```

### P10 — ROUTE IP: desempate por prioridad

```bash
printf 'SET ROUTE tie_hi NETWORK NUMBER 192.168.0.0 MASK /16 PRIORITY 9\n' | nc -q1 localhost 9666
printf 'SET ROUTE tie_lo NETWORK NUMBER 192.168.0.0 MASK /16 PRIORITY 2\n' | nc -q1 localhost 9666
printf 'ROUTE IP 192.168.5.5\n' | nc -q1 localhost 9666
```

**Esperado:** `tie_lo` (prioridad 2 < 9).

### P11 — ROUTE IP con DEBUG y sin coincidencia

```bash
printf 'ROUTE IP 10.5.0.7 DEBUG true\n' | nc -q1 localhost 9666  # candidatos + Selected + nombre
printf 'ROUTE IP 8.8.8.8\n' | nc -q1 localhost 9666              # No matching route!
```

### P12 — DEL ROUTE y efecto en el enrutamiento

```bash
printf 'DEL ROUTE specific\n' | nc -q1 localhost 9666   # -> Route specific deleted
printf 'ROUTE IP 10.5.0.7\n' | nc -q1 localhost 9666    # -> broad (specific ya no existe)
printf 'DEL ROUTE specific\n' | nc -q1 localhost 9666   # -> Route name 'specific' not found!
```

### P13 — Pruebas unitarias

```bash
cd T2/server
cargo test
```

> **TODO:** actualmente solo existe la prueba unitaria del cargador de
> variables de entorno (`models/mod.rs`). Falta agregar pruebas unitarias
> para las primitivas de cálculo y de rutas.

---

## 7. Estado de funcionalidades

| Primitiva | Estado | Nota |
|---|---|---|
| `GET BROADCAST` | Funciona | — |
| `GET NETWORK NUMBER` | Funciona | — |
| `GET HOSTS RANGE` | Funciona parcial | devuelve `a - b`; el enunciado pide `red.{1-N}` |
| `GET NETMASK` | Funciona | — |
| `GET HOSTS COUNT` | Funciona | — |
| `GET IP CLASS` | Funciona parcial | devuelve `A`; el enunciado pide `Clase A` |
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
| Despliegue con Helm / Kubernetes | **Pendiente (TODO)** | requerido por el enunciado |
| Pruebas unitarias de primitivas | **Pendiente (TODO)** | solo existe la del cargador de env |
| Capturas de pantalla de pruebas | **Pendiente (TODO)** | — |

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
| `GET IP CLASS` devuelve `A` y no `Clase A` | Desviación de formato pendiente | Ver sección 7 |
| `GET HOSTS RANGE` devuelve `a - b` y no `red.{1-N}` | Desviación de formato pendiente | Ver sección 7 |

### 10.3 Referencias

- PDF de enunciado: `Tareas_2026-01-IC7602-T2.pdf`
- Documentación de Rust: <https://doc.rust-lang.org/>
- Crate `tokio`: <https://docs.rs/tokio/>
- Crate `wildcard`: <https://docs.rs/wildcard/>
