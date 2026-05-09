# Proyecto 1 — DNS System: DNS API, DNS Interceptor y Health Checker

**Tecnológico de Costa Rica — Redes (IC7602)**
**Primer Semestre 2026**

---

| Integrante | Carné |
| --- | --- |
| _Israel Antonio Herrera Campos_ | _2017080060_ |
| _Kendall Josué Piedra Navarro_ | _2023164712_ |
| _Raúl Sanabria Marroquín_ | _2020182835_ |
| _Jose Pablo Sequeira Chacón_ | _2019380131_ |

**Fecha:** Mayo 2026

---

## Tabla de Contenidos

1. [Arquitectura](#1-arquitectura)
2. [Tecnologías utilizadas](#2-tecnologías-utilizadas)
3. [Componentes del sistema](#3-componentes-del-sistema)
   - [3.1 DNS API (Go + Echo)](#31-dns-api-go--echo)
   - [3.2 DNS Interceptor (Rust + Tokio)](#32-dns-interceptor-rust--tokio)
   - [3.3 Health Checker (C)](#33-health-checker-c)
   - [3.4 DNS UI (Angular)](#34-dns-ui-angular)
4. [Instrucciones de ejecución](#4-instrucciones-de-ejecución)
5. [Variables de entorno](#5-variables-de-entorno)
6. [Endpoints disponibles](#6-endpoints-disponibles)
7. [Pruebas realizadas](#7-pruebas-realizadas)
8. [Recomendaciones](#8-recomendaciones)
9. [Conclusiones](#9-conclusiones)

---

## 1. Arquitectura

El sistema está compuesto por cuatro componentes principales que se comunican entre sí para proveer un servicio DNS inteligente con routing geográfico, balanceo de carga y monitoreo de salud.

```mermaid
graph TB
    Client["🖥️ DNS Client\n(nslookup / OS resolver)"]
    UI["🌐 DNS UI\n(Angular · Puerto 80)"]
    Interceptor["⚡ DNS Interceptor\n(Rust + Tokio · UDP:53)"]
    API["🔧 DNS API\n(Go + Echo · Puerto 8080)"]
    Firebase["☁️ Firebase\n(Firestore + Cloud Storage)"]
    PublicDNS["🌍 DNS Público\n(8.8.8.8:53)"]
    HealthChecker["🏥 Health Checker\n(C + pthreads)"]

    Client -- "UDP:53 DNS Query" --> Interceptor
    Interceptor -- "HTTP GET /api/exists" --> API
    Interceptor -- "HTTP GET /api/ip2country" --> API
    Interceptor -- "HTTP POST /api/dns_resolver (BASE64)" --> API
    Interceptor -- "HTTP GET /api/get_records" --> API
    API -- "Firestore CRUD" --> Firebase
    API -- "Cloud Storage (MMDB files)" --> Firebase
    API -- "UDP Forward" --> PublicDNS
    HealthChecker -- "HTTP GET checks" --> API
    HealthChecker -- "HTTP PUT /api/update_health" --> API
    UI -- "HTTP :8080" --> API
    Interceptor -- "UDP:53 DNS Response" --> Client
```

### Flujo de una consulta DNS estándar

```mermaid
sequenceDiagram
    participant C as DNS Client
    participant I as Interceptor (Rust)
    participant A as DNS API (Go)
    participant F as Firebase
    participant D as DNS Público

    C->>I: UDP Query (ej. ejemplo.com tipo A)
    I->>A: GET /api/exists?name=ejemplo.com&type=A
    A->>F: Consulta Firestore
    F-->>A: Registro encontrado / no encontrado
    A-->>I: true / false

    alt Registro existe y está saludable
        I->>A: GET /api/ip2country?ip=<client_ip>
        A-->>I: country_code
        I->>A: GET /api/get_records (filtra por nombre)
        A-->>I: Record con tipo (Regular/Weight/RoundTrip/Geo)
        I->>I: Aplica algoritmo de selección
        I-->>C: Respuesta DNS con IP seleccionada
    else No existe o está caído
        I->>A: POST /api/dns_resolver (query BASE64)
        A->>D: Forward UDP query
        D-->>A: Respuesta DNS
        A-->>I: Respuesta BASE64
        I-->>C: Respuesta DNS reenviada
    end
```

### Flujo del Health Checker

```mermaid
sequenceDiagram
    participant HC as Health Checker (C)
    participant A as DNS API (Go)
    participant F as Firebase
    participant S as Servicios Externos

    loop Cada CYCLE_INTERVAL segundos
        HC->>A: GET /api/health_checks/http
        HC->>A: GET /api/health_checks/tcp
        A->>F: Lee configuraciones
        F-->>A: Lista de checks
        A-->>HC: HTTP checks + TCP checks

        par Workers en paralelo (por país)
            HC->>S: TCP connect con timeout
            HC->>S: HTTP GET con curl
            S-->>HC: RTT + status code
        end

        HC->>HC: Votación por mayoría simple
        HC->>A: PUT /api/update_health (resultados)
        A->>F: Actualiza campo healthy en Firestore
    end
```

---

## 2. Tecnologías utilizadas

| Tecnología | Versión | Uso en el proyecto |
|---|---|---|
| Go | 1.25.0 | Lenguaje del DNS API |
| Echo | v4 (vía Firebase SDK) | Framework HTTP del DNS API |
| Firebase Admin SDK | v4.19.0 | Acceso a Firestore y Cloud Storage |
| MaxMind MMDB | dbip-city-lite-2026-04 | Base de datos IP a ciudad/país |
| Rust | 1.88 | Lenguaje del DNS Interceptor |
| Tokio | 1.x | Runtime async del Interceptor |
| trust-dns-proto | 0.22 | Parsing/building de paquetes DNS |
| reqwest | 0.12 | Cliente HTTP del Interceptor |
| keshvar | 0.5.0 | Geolocalización y países (feature geo) |
| rapidgeo-distance | 0.2.2 | Cálculo de distancia geográfica |
| C | C11 | Lenguaje del Health Checker |
| libcurl | 4 (openssl) | Requests HTTP/TCP del Health Checker |
| cJSON | Sistema | Parsing JSON en C |
| POSIX Threads | POSIX | Thread pool del Health Checker |
| Angular | 21.2.0 | Framework del DNS UI |
| TypeScript | 5.9.2 | Lenguaje del DNS UI |
| Tailwind CSS | 4.1.12 | Estilos del DNS UI |
| RxJS | 7.8.0 | Programación reactiva en Angular |
| ngx-cookie-service | 21.3.1 | Manejo de cookies de sesión |
| Vitest | 4.0.8 | Framework de testing del DNS UI |
| nginx | alpine | Servidor web para la UI en producción |
| Docker | 24+ | Containerización de todos los servicios |
| Firebase Firestore | — | Base de datos principal |
| Firebase Cloud Storage | — | Almacenamiento de archivos MMDB |

---

## 3. Componentes del sistema

### 3.1 DNS API (Go + Echo)

La DNS API es el núcleo del sistema. Es un servidor HTTP REST escrito en Go que actúa como intermediario entre el Interceptor, el Health Checker y la UI. Gestiona los registros DNS, la geolocalización de IPs y las configuraciones de health checks, almacenando todo en Firebase Firestore.

#### Estructura de archivos

```
dns_api/
├── main.go                              # Punto de entrada, inicialización Firebase
├── go.mod                               # Módulo Go y dependencias
├── go.sum
├── Dockerfile                           # Multi-stage build (golang:1.25-alpine → alpine:3.21)
├── .env                                 # Variables de entorno (no en repositorio)
└── internal/
    ├── auth/
    │   └── auth.go                      # Autenticación con cookies
    ├── client/
    │   └── dns_forwarder.go             # Cliente UDP para reenviar queries a DNS externo
    ├── firebase/
    │   └── firestore.go                 # Capa de abstracción para Firestore
    ├── health_checks/
    │   └── health_checks.go             # CRUD de configuraciones de health checks
    ├── ipdb/
    │   └── ipdb.go                      # Geolocalización: Firestore primero, MMDB como fallback
    ├── records/
    │   ├── models.go                    # Definición de tipos y structs de registros DNS
    │   └── records.go                   # CRUD de registros DNS en Firestore
    └── server/
        ├── server.go                    # Configuración del servidor HTTP con CORS
        └── routes.go                    # Handlers de todos los endpoints (444 líneas)
```

#### Modelos de datos principales

```go
// Tipos de registro estándar
type standardRecordType string
const (
    A    standardRecordType = "A"
    AAAA standardRecordType = "AAAA"
)

// Estrategias de distribución
type customType string
const (
    Regular  customType = "Regular"   // Round-robin simple
    RoundTrip customType = "RoundTrip" // Menor latencia por geografía
    Weight   customType = "Weight"    // Distribución ponderada
    Geo      customType = "Geo"       // Por país del cliente
)

// Dato de latencia por país (para RoundTrip)
type RoundTripData struct {
    Country string `json:"country"`
    Latency uint32 `json:"latency"`
}

// Un entrada en un registro DNS
type CustomData struct {
    Data    string          `json:"data"`    // IP address
    Values  CustomDataValue `json:"values"`  // Metadatos según tipo
    Healthy bool            `json:"healthy"` // Estado de salud
}

// Registro DNS completo
type Record struct {
    Name   string            `json:"name"`
    TTL    uint32            `json:"ttl"`
    Class  uint16            `json:"class"`
    Type   standardRecordType `json:"type"`    // A o AAAA
    Data   []CustomData      `json:"data"`
    Custom customType        `json:"custom"`   // Estrategia
}
```

#### Decisiones de diseño

- **Separación de handlers por responsabilidad:** cada handler en `routes.go` está aislado y llama a funciones de los paquetes `internal/records`, `internal/ipdb`, `internal/health_checks`.
- **Firebase como única fuente de verdad:** Firestore almacena registros, health checks e IP2Location. Cloud Storage almacena los archivos `.mmdb` de MaxMind que se descargan al iniciar.
- **MMDB con fallback a Firestore:** la geolocalización consulta primero Firestore (tabla ip2city personalizable) y usa el archivo MMDB solo como fallback, permitiendo registros customizados.
- **Autenticación por cookie:** las operaciones de escritura requieren un cookie con `username` y `auth_token`, validados contra un conjunto de credenciales en Firestore.
- **BASE64 para paquetes DNS:** el endpoint `/api/dns_resolver` recibe el paquete DNS raw codificado en BASE64, lo decodifica, lo reenvía al DNS externo vía UDP y devuelve la respuesta también en BASE64.
- **CORS habilitado:** el servidor configura CORS para permitir requests desde la UI Angular.

---

### 3.2 DNS Interceptor (Rust + Tokio)

El DNS Interceptor es un servidor UDP escrito en Rust que escucha en el puerto 53. Intercepta todas las queries DNS que le llegan, consulta la API para determinar si tiene un registro personalizado para ese dominio, aplica la lógica de routing inteligente y devuelve la respuesta al cliente. Si no tiene registro, hace de proxy hacia la API que lo reenvía al DNS público.

#### Estructura de archivos

```
dns_interceptor/
├── Cargo.toml                           # Manifiesto Rust (edition 2024)
├── Cargo.lock
├── Dockerfile                           # Multi-stage (rust:1.88 → debian:bookworm-slim)
├── .env
└── src/
    ├── main.rs                          # Servidor UDP, spawn de tasks Tokio por request
    ├── models/
    │   ├── mod.rs
    │   ├── record.rs                    # Estructuras de datos (Record, CustomData, etc.)
    │   └── countries.rs                 # Mapeo de códigos ISO 3166 a nombres de país
    ├── record/
    │   └── record.rs                    # Singleton del contador round-robin (parking_lot)
    └── dns/
        ├── requests.rs                  # Handler principal de queries DNS
        ├── record_types.rs              # Algoritmos de selección por tipo de record
        └── http_client.rs              # Cliente HTTP hacia la DNS API
```

#### Flujo de procesamiento de una query

```
1. Recibir datagrama UDP en puerto 53
2. Parsear con trust-dns-proto → obtener dominio y tipo
3. Si tipo ≠ A/AAAA (MX, TXT, CNAME, etc.):
   → Codificar query en BASE64
   → POST /api/dns_resolver
   → Decodificar respuesta y enviar al cliente
4. Si tipo = A o AAAA:
   → GET /api/exists?name=<domain>&type=<type>
   5. Si NO existe → ir al paso 3 (forward)
   6. Si SÍ existe:
      → GET /api/ip2country?ip=<client_ip>  (código de país del cliente)
      → GET /api/get_records (filtrar por nombre)
      → Seleccionar IP según tipo de Custom:
          - Regular  → select_round_robin()
          - Weight   → select_weighted()
          - RoundTrip → select_round_trip()
          - Geo      → select_geo()
      → Si IP seleccionada unhealthy → fallback a forward
      → Construir respuesta DNS con trust-dns-proto
      → Enviar al cliente
```

#### Algoritmos de selección por tipo de registro

**Regular (Round-Robin):**
```rust
fn select_round_robin(data: &[CustomData]) -> Option<&CustomData> {
    // Filtra solo los registros saludables
    // Usa un contador singleton (parking_lot::Mutex) que se incrementa
    // con cada request, garantizando distribución uniforme
    let healthy: Vec<_> = data.iter().filter(|d| d.healthy).collect();
    let idx = COUNTER.fetch_add(1, Ordering::Relaxed) % healthy.len();
    healthy.get(idx)
}
```

**Weight (Ponderado):**
- Calcula la suma total de pesos de registros saludables
- Genera un número aleatorio en el rango [0, suma_total)
- Itera acumulando pesos hasta superar el número aleatorio
- Registros con mayor `weight` tienen proporcionalmente más probabilidad

**RoundTrip (Menor latencia):**
- Para cada registro en Data, toma su arreglo de `RoundTripData` (pares country→latency)
- Construye un mapa: país → IP con menor latencia hacia ese país
- Determina el país del cliente con `get_ip_country_code()`
- Si el país del cliente está en el mapa, retorna esa IP directamente
- Si no, usa `keshvar` + `rapidgeo-distance` para encontrar el país más cercano geográficamente

**Geo (Geográfico):**
- Determina el país del cliente
- Busca en Data el registro cuyo campo `geo` coincida exactamente con el país del cliente
- Si no hay coincidencia exacta, busca el país más cercano geográficamente con `keshvar`
- Si ningún registro es saludable, hace fallback al forward

#### Decisiones de diseño

- **Rust async con Tokio:** cada request UDP se maneja en un `tokio::spawn`, permitiendo alta concurrencia sin bloqueo.
- **trust-dns-proto:** biblioteca madura para parsing y construcción de paquetes DNS conforme a RFC1035/RFC2929, evitando manipulación manual de bytes.
- **Singleton thread-safe para round-robin:** usa `parking_lot::Mutex` para el contador global del algoritmo round-robin, garantizando consistencia entre tasks concurrentes.
- **keshvar para geolocalización:** la crate `keshvar` provee datos geográficos (lat/lon) de países por código ISO 3166, permitiendo calcular distancias cuando no hay match exacto de país.
- **Fallback automático:** si un registro existe pero todos sus endpoints están marcados como unhealthy, el Interceptor hace fallback transparente al DNS público.

---

### 3.3 Health Checker (C)

El Health Checker es un proceso escrito en C que corre periódicamente para verificar la disponibilidad de los servicios registrados en el sistema DNS. Opera con un thread pool, donde cada worker simula una ubicación geográfica diferente. Los resultados se agregan por votación de mayoría simple y se reportan a la DNS API para actualizar el estado de salud de cada registro.

#### Estructura de archivos

```
health_checker/
├── main.c              # Loop principal, orquestación del thread pool
├── fetcher.c / .h      # Obtiene definiciones de checks desde la API
├── checker.c / .h      # Ejecuta checks TCP y HTTP, sistema de votación
├── reporter.c / .h     # Envía resultados de salud a la API
├── thread_pool.c / .h  # Implementación del pool de threads con POSIX
├── Makefile            # Compilación con gcc
├── Dockerfile          # Multi-stage (gcc:14 → debian:bookworm-slim)
└── .env
```

#### Flujo principal

```c
// main.c — bucle simplificado
while (1) {
    // 1. Obtener definiciones de checks
    HTTPCheck *http_checks = fetch_http_checks(HTTP_CHECKS_URL);
    TCPCheck  *tcp_checks  = fetch_tcp_checks(TCP_CHECKS_URL);

    // 2. Crear ballots (estructura de votación por check)
    Ballot *ballots = create_ballots(http_checks, tcp_checks, workers, n_workers);

    // 3. Encolar tareas en el thread pool
    for each ballot:
        thread_pool_submit(pool, run_check_vote, ballot);

    // 4. Esperar que todos los workers terminen
    thread_pool_wait(pool);

    // 5. El último worker que vota reporta el resultado
    // report_health(REPORT_URL, result)  ← en checker.c

    sleep(CYCLE_INTERVAL);
}
```

#### Sistema de votación por mayoría

Cada "ballot" representa un dominio+IP que se está monitoreando. Cada worker (que simula un país) ejecuta el check y emite un voto (saludable/no saludable). El último worker en terminar contabiliza los votos:

```c
// checker.c — simplificado
void run_check_vote(void *arg) {
    BallotEntry *entry = (BallotEntry *)arg;

    bool healthy = run_check(entry->check, entry->worker.penalty_ms);
    double rtt   = measure_rtt(entry->check);

    pthread_mutex_lock(&entry->ballot->mutex);
    entry->ballot->votes_healthy += healthy ? 1 : 0;
    entry->ballot->votes_total++;
    entry->ballot->rtt_sum += rtt;

    bool is_last = (entry->ballot->votes_total == entry->ballot->n_workers);
    pthread_mutex_unlock(&entry->ballot->mutex);

    if (is_last) {
        bool result = entry->ballot->votes_healthy > (entry->ballot->n_workers / 2);
        double avg_rtt = entry->ballot->rtt_sum / entry->ballot->n_workers;
        report_health(REPORT_URL, entry->check->domain, entry->check->ip, result, avg_rtt);
    }
}
```

#### Tipos de health check soportados

**TCP Check:**
Verifica que se puede establecer una conexión TCP al host:puerto especificado. Usa sockets no bloqueantes con `select()` para respetar el timeout configurado. Mide el RTT con `CLOCK_MONOTONIC`.

```json
{
  "ip": "10.0.0.1",
  "port": 80,
  "timeout_ms": 5000,
  "retries": 3,
  "interval_s": 30,
  "domain": "ejemplo.com"
}
```

**HTTP Check:**
Realiza una petición HTTP(S) al endpoint configurado usando libcurl. Valida que el código de respuesta HTTP esté en la lista de códigos esperados.

```json
{
  "url": "http://ejemplo.com/health",
  "timeout_ms": 5000,
  "retries": 3,
  "interval_s": 30,
  "expected_codes": [200, 204],
  "domain": "ejemplo.com",
  "ip": "10.0.0.1"
}
```

#### Configuración de workers geográficos

El formato de la variable `WORKERS` define qué países simula el Health Checker y un "penalty" en milisegundos que se suma al RTT medido para simular latencia desde esa ubicación:

```
WORKERS=[[CR,100],[US,30],[CA,40],[MX,50]]
```

Este ejemplo configura 4 workers: Costa Rica (+100ms), Estados Unidos (+30ms), Canadá (+40ms) y México (+50ms). El RTT reportado para el tipo RoundTrip ya incluye esta penalización simulada.

#### Comunicación con la DNS API

| Acción | Método | Endpoint |
|--------|--------|----------|
| Obtener HTTP checks | GET | `$HTTP_CHECKS_URL` |
| Obtener TCP checks | GET | `$TCP_CHECKS_URL` |
| Reportar resultado de salud | PUT | `$REPORT_URL` |

La autenticación al reportar usa `DNS_API_USER` y `DNS_API_KEY` enviados como headers o parámetros según la configuración del API.

#### Decisiones de diseño

- **POSIX sockets para TCP:** uso directo de `socket()`, `connect()`, `select()` en modo no bloqueante para control preciso del timeout sin depender de librerías adicionales.
- **libcurl para HTTP:** evita reimplementar HTTP desde cero, con soporte nativo para HTTPS, redirecciones y timeouts.
- **Thread pool propio:** implementado con `pthread_create`, `pthread_mutex_t` y `sem_t` para reusar threads entre ciclos.
- **`CLOCK_MONOTONIC` para RTT:** garantiza mediciones de tiempo consistentes independientemente de cambios de reloj del sistema.

---

### 3.4 DNS UI (Angular)

La DNS UI es una aplicación web de página única (SPA) construida con Angular 21. Permite gestionar visualmente todos los recursos del sistema: registros DNS, mapeos IP a país, y configuraciones de health checks HTTP y TCP. En producción se sirve con nginx.

#### Estructura de archivos

```
dns_ui/
├── package.json                         # Angular 21.2.0, Tailwind 4.1, Vitest 4.0.8
├── angular.json                         # Configuración del CLI de Angular
├── tsconfig.json
├── Dockerfile                           # Multi-stage (node:22-alpine → nginx:alpine)
└── src/
    ├── main.ts                          # Bootstrap de la aplicación
    ├── styles.css                       # Estilos globales con Tailwind
    └── app/
        ├── app.ts                       # Componente raíz con router-outlet
        ├── app.routes.ts                # Definición de rutas
        ├── guards/
        │   └── auth.guard.ts            # Guard de autenticación (verifica cookie)
        ├── models/
        │   ├── record.model.ts          # Interfaces TypeScript para registros DNS
        │   ├── ip2location.model.ts     # Interfaces para mapeos IP → País
        │   └── health-check.model.ts   # Interfaces para HTTP/TCP checks
        ├── services/
        │   └── api.service.ts           # Servicio HTTP para todos los endpoints (RxJS)
        └── components/
            ├── login/                   # Pantalla de inicio de sesión
            ├── records/                 # CRUD de registros DNS
            ├── ip2location/             # CRUD de mapeos IP → País
            ├── http-checks/             # CRUD de health checks HTTP
            └── tcp-checks/              # CRUD de health checks TCP
```

#### Paneles disponibles

| Panel | Descripción |
|-------|-------------|
| Login | Autenticación con usuario y contraseña; guarda `username` y `auth_token` en cookies |
| DNS Records | Crear, editar, eliminar registros DNS con soporte para los 4 tipos de distribución |
| IP to Country | Gestionar la base de datos personalizada de IP → País |
| HTTP Checks | Configurar health checks HTTP (URL, timeout, retries, códigos esperados) |
| TCP Checks | Configurar health checks TCP (host, port, timeout, retries) |

#### Formulario de registro DNS

El formulario de creación/edición de registros adapta sus campos dinámicamente según el tipo de distribución seleccionado:

| Tipo | Campos adicionales |
|------|-------------------|
| Regular | (ninguno — solo IPs) |
| Weight | `weight` (número) por cada IP |
| RoundTrip | Por cada IP: lista de `(country, latency)` |
| Geo | `country_code` (ISO 3166) por cada IP |

#### Servicio API (api.service.ts)

Centraliza toda la comunicación con la DNS API. Usa `HttpClient` de Angular con `Observable<T>` y adjunta automáticamente las cookies de autenticación a las peticiones que lo requieren:

```typescript
// Ejemplo — obtener registros
getRecords(): Observable<DnsRecord[]> {
    return this.http.get<DnsRecord[]>(
        `${environment.DNS_API_HOST}/api/get_records`
    );
}

// Ejemplo — agregar registro (autenticado)
addRecord(record: DnsRecord): Observable<void> {
    const params = this.queryParams(); // agrega username y auth_token
    return this.http.post<void>(
        `${environment.DNS_API_HOST}/api/add_record`,
        record,
        { params }
    );
}
```

#### Decisiones de diseño

- **Angular standalone components:** usa la API moderna de Angular sin NgModules, simplificando la estructura.
- **Tailwind CSS 4:** estilos utilitarios sin CSS personalizado, garantizando consistencia visual.
- **ngx-cookie-service:** abstracción del manejo de cookies del navegador para las credenciales de sesión.
- **Guards de ruta:** `auth.guard.ts` verifica la presencia del cookie antes de permitir acceso a rutas protegidas.
- **nginx con fallback a index.html:** la configuración de nginx redirige todas las rutas no encontradas al `index.html` de Angular, permitiendo que el router del cliente maneje la navegación.

---

## 4. Instrucciones de ejecución

### Prerrequisitos

- Docker 24+ instalado
- Cuenta y proyecto en Firebase (Firestore habilitado + Cloud Storage)
- Archivos MMDB de MaxMind (`dbip-city-lite` y `dbip-country-lite`) subidos al bucket de Firebase Storage
- Credenciales de Firebase (Service Account JSON)

### Paso 1: Clonar el repositorio

```bash
git clone https://github.com/<org>/2026-01-IC7602
cd 2026-01-IC7602/P1
```

### Paso 2: Configurar variables de entorno

Crear los archivos `.env` para cada servicio (ver sección [5. Variables de entorno](#5-variables-de-entorno)). **No commitear estos archivos al repositorio.**

```bash
# Estructura de archivos .env requeridos:
P1/
├── dns_api/.env
├── dns_interceptor/.env
└── health_checker/.env
```

### Paso 3: Construir las imágenes Docker

```bash
# DNS API
docker build -t dns-api:latest ./dns_api

# DNS Interceptor
docker build -t dns-interceptor:latest ./dns_interceptor

# Health Checker
docker build -t health-checker:latest ./health_checker

# DNS UI
docker build -t dns-ui:latest ./dns_ui
```

### Paso 4: Crear la red Docker compartida

```bash
docker network create dns-network
```

### Paso 5: Iniciar los contenedores

**DNS API (iniciar primero — los demás dependen de ella):**
```bash
docker run -d \
  --name dns-api \
  --network dns-network \
  --env-file ./dns_api/.env \
  -p 8080:8080 \
  dns-api:latest
```

**DNS Interceptor:**
```bash
docker run -d \
  --name dns-interceptor \
  --network dns-network \
  --env-file ./dns_interceptor/.env \
  -e DNS_API=http://dns-api:8080 \
  -p 53:53/udp \
  dns-interceptor:latest
```

**Health Checker:**
```bash
docker run -d \
  --name health-checker \
  --network dns-network \
  --env-file ./health_checker/.env \
  -e REPORT_URL=http://dns-api:8080/api/update_health \
  -e HTTP_CHECKS_URL=http://dns-api:8080/api/health_checks/http \
  -e TCP_CHECKS_URL=http://dns-api:8080/api/health_checks/tcp \
  health-checker:latest
```

**DNS UI:**
```bash
docker run -d \
  --name dns-ui \
  --network dns-network \
  -e DNS_API_HOST=http://localhost:8080 \
  -p 80:80 \
  dns-ui:latest
```

### Paso 6: Verificar que los contenedores están corriendo

```bash
docker ps
```

Salida esperada:

```
CONTAINER ID   IMAGE                  STATUS        PORTS
xxxxxxxxxxxx   dns-api:latest         Up X seconds  0.0.0.0:8080->8080/tcp
xxxxxxxxxxxx   dns-interceptor:latest Up X seconds  0.0.0.0:53->53/udp
xxxxxxxxxxxx   health-checker:latest  Up X seconds
xxxxxxxxxxxx   dns-ui:latest          Up X seconds  0.0.0.0:80->80/tcp
```

### Paso 7: Probar el sistema

**Verificar que la API responde:**
```bash
curl http://localhost:8080/api/get_records
```

**Probar resolución DNS con nslookup:**
```bash
nslookup ejemplo.com 127.0.0.1
```

**Acceder a la UI:**
Abrir en el navegador: `http://localhost`

### Paso 8: Detener los contenedores

```bash
docker stop dns-api dns-interceptor health-checker dns-ui
docker rm dns-api dns-interceptor health-checker dns-ui
docker network rm dns-network
```

### Tabla de puertos

| Servicio | Puerto Host | Puerto Contenedor | Protocolo |
|----------|-------------|-------------------|-----------|
| DNS API | 8080 | 8080 | TCP |
| DNS Interceptor | 53 | 53 | UDP |
| DNS UI | 80 | 80 | TCP |
| Health Checker | — | — | (solo cliente) |

---

## 5. Variables de entorno

### DNS API (`dns_api/.env`)

| Variable | Requerida | Descripción | Valor por defecto |
|---|---|---|---|
| `FIREBASE_PROJECT_ID` | Sí | ID del proyecto Firebase | — |
| `FIREBASE_SA_JSON` | Sí | JSON del Service Account de Firebase (string) | — |
| `FIREBASE_STORAGE_BUCKET` | Sí | Nombre del bucket de Cloud Storage | — |
| `IP2CITY_BUCKET_FILENAME` | Sí | Nombre del archivo MMDB de ciudades en el bucket | — |
| `IP2CITY_LOCAL_FILENAME` | Sí | Nombre local del archivo MMDB de ciudades | `ip2city.mmdb` |
| `IP2COUNTRY_BUCKET_FILENAME` | Sí | Nombre del archivo MMDB de países en el bucket | — |
| `IP2COUNTRY_LOCAL_FILENAME` | Sí | Nombre local del archivo MMDB de países | `ip2country.mmdb` |
| `IP2LOCATION_FIRESTORE_COLLECTION` | Sí | Nombre de la colección Firestore para IP2City | `ip2city` |
| `PORT` | No | Puerto HTTP del servidor | `8080` |
| `REMOTE_DNS` | No | Dirección del DNS externo para forwards | `8.8.8.8:53` |

### DNS Interceptor (`dns_interceptor/.env`)

| Variable | Requerida | Descripción | Valor por defecto |
|---|---|---|---|
| `DNS_API` | Sí | URL base de la DNS API | — |
| `DNS_EXISTS_ENDPOINT` | No | Path del endpoint de verificación | `/api/exists` |
| `DNS_RESOLVER_ENDPOINT` | No | Path del endpoint de resolución | `/api/dns_resolver` |
| `IP_COUNTRY_ENDPOINT` | No | Path del endpoint IP→País | `/api/ip2country` |
| `PORT` | No | Puerto UDP del servidor DNS | `53` |

### Health Checker (`health_checker/.env`)

| Variable | Requerida | Descripción | Valor por defecto |
|---|---|---|---|
| `DNS_API_USER` | Sí | Usuario para autenticarse en la API | — |
| `DNS_API_KEY` | Sí | Auth token para autenticarse en la API | — |
| `REPORT_URL` | Sí | URL completa del endpoint de reporte de salud | — |
| `HTTP_CHECKS_URL` | Sí | URL para obtener definiciones de HTTP checks | — |
| `TCP_CHECKS_URL` | Sí | URL para obtener definiciones de TCP checks | — |
| `WORKERS` | Sí | Lista de workers con país y penalización en ms | — |
| `CYCLE_INTERVAL` | No | Segundos entre ciclos de verificación | `600` |

Ejemplo de `WORKERS`:
```
WORKERS=[[CR,100],[US,30],[CA,40],[MX,50]]
```

### DNS UI (variable de entorno en runtime)

| Variable | Requerida | Descripción | Valor por defecto |
|---|---|---|---|
| `DNS_API_HOST` | Sí | URL base de la DNS API accesible desde el navegador | — |

---

## 6. Endpoints disponibles

### Para el DNS Interceptor

#### `GET /api/exists`
Verifica si existe un registro DNS personalizado para un dominio.

```bash
curl "http://localhost:8080/api/exists?name=ejemplo.com&type=A"
```

Respuesta: `true` o `false` (text/plain)

---

#### `POST /api/dns_resolver`
Recibe un paquete DNS raw codificado en BASE64, lo reenvía al DNS externo y retorna la respuesta en BASE64.

```bash
# Paquete DNS codificado en BASE64
curl -X POST "http://localhost:8080/api/dns_resolver" \
  -H "Content-Type: text/plain" \
  -d "AAABAAABAAAAAAAAA..."
```

Respuesta: string BASE64 de la respuesta DNS

---

#### `GET /api/ip2country`
Devuelve el código de país ISO 3166 de una dirección IP.

```bash
curl "http://localhost:8080/api/ip2country?ip=8.8.8.8"
```

Respuesta:
```json
{ "code": "US", "country": "United States" }
```

---

### Para la DNS UI (lectura pública)

#### `GET /api/get_records`
Lista todos los registros DNS almacenados.

```bash
curl "http://localhost:8080/api/get_records"
```

Respuesta:
```json
[
  {
    "name": "ejemplo.com",
    "ttl": 300,
    "class": 1,
    "type": "A",
    "custom": "Geo",
    "data": [
      { "data": "10.0.0.1", "healthy": true, "values": { "geo": "CR" } },
      { "data": "10.0.0.2", "healthy": true, "values": { "geo": "US" } }
    ]
  }
]
```

---

#### `GET /api/get_ip2locations`
Lista todos los mapeos IP → País personalizados.

```bash
curl "http://localhost:8080/api/get_ip2locations"
```

---

#### `GET /api/health_checks/http`
Lista todas las configuraciones de health checks HTTP.

```bash
curl "http://localhost:8080/api/health_checks/http"
```

---

#### `GET /api/health_checks/tcp`
Lista todas las configuraciones de health checks TCP.

```bash
curl "http://localhost:8080/api/health_checks/tcp"
```

---

### Para la DNS UI (escritura — requieren autenticación)

#### `POST /api/login`
Autenticación. Establece cookies `username` y `auth_token`.

```bash
curl -X POST "http://localhost:8080/api/login" \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "secret"}'
```

---

#### `POST /api/add_record`
Crea un nuevo registro DNS.

```bash
curl -X POST "http://localhost:8080/api/add_record?username=admin&auth_token=TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "test.com",
    "ttl": 300,
    "class": 1,
    "type": "A",
    "custom": "Regular",
    "data": [
      { "data": "10.0.0.1", "healthy": true, "values": { "regular": 0 } }
    ]
  }'
```

---

#### `PUT /api/update_record`
Actualiza un registro DNS existente.

```bash
curl -X PUT "http://localhost:8080/api/update_record?username=admin&auth_token=TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "name": "test.com", ... }'
```

---

#### `DELETE /api/delete_record`
Elimina un registro DNS.

```bash
curl -X DELETE "http://localhost:8080/api/delete_record?username=admin&auth_token=TOKEN&name=test.com"
```

---

#### `PUT /api/update_health`
Actualiza el estado de salud de un registro (usado por el Health Checker).

```bash
curl -X PUT "http://localhost:8080/api/update_health?username=health_checker&auth_token=TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "test.com",
    "ip": "10.0.0.1",
    "healthy": true,
    "results": [{ "country": "CR", "latency": 120 }]
  }'
```

---

#### `POST /api/add_ip2location` / `PUT /api/update_ip2location` / `DELETE /api/delete_ip2location`
CRUD de mapeos IP → País personalizados.

```bash
curl -X POST "http://localhost:8080/api/add_ip2location?username=admin&auth_token=TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "ip": "192.168.1.0/24", "country": "Costa Rica", "code": "CR" }'
```

---

#### `POST /api/add_http_check` / `PUT /api/update_http_check` / `DELETE /api/delete_http_check`
CRUD de health checks HTTP.

```bash
curl -X POST "http://localhost:8080/api/add_http_check?username=admin&auth_token=TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "http://10.0.0.1/health",
    "timeout_ms": 5000,
    "retries": 3,
    "interval_s": 60,
    "expected_codes": [200],
    "domain": "test.com",
    "ip": "10.0.0.1"
  }'
```

---

#### `POST /api/add_tcp_check` / `PUT /api/update_tcp_check` / `DELETE /api/delete_tcp_check`
CRUD de health checks TCP.

```bash
curl -X POST "http://localhost:8080/api/add_tcp_check?username=admin&auth_token=TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "ip": "10.0.0.1",
    "port": 80,
    "timeout_ms": 3000,
    "retries": 2,
    "interval_s": 30,
    "domain": "test.com"
  }'
```

---

## 7. Pruebas realizadas

### 7.1 Pruebas unitarias — DNS UI (Angular + Vitest)

Las pruebas unitarias existentes se encuentran en `dns_ui/src/app/app.spec.ts` y usan Angular TestBed con Vitest como runner.

**Ejecutar pruebas:**
```bash
cd dns_ui
npm test
```

#### Test 1: Creación del componente raíz

| Campo | Detalle |
|-------|---------|
| Nombre | `should create the app` |
| Framework | Angular TestBed + Vitest |
| Archivo | `src/app/app.spec.ts` |
| Verifica | Que el componente raíz `App` se instancia correctamente |

```typescript
it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
});
```

**Salida esperada:**
```
✓ App > should create the app (15ms)
```

---

#### Test 2: Render del título

| Campo | Detalle |
|-------|---------|
| Nombre | `should render title` |
| Framework | Angular TestBed + Vitest |
| Archivo | `src/app/app.spec.ts` |
| Verifica | Que el componente raíz renderiza correctamente en el DOM |

```typescript
it('should render title', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).not.toBeNull();
});
```

**Salida esperada:**
```
✓ App > should render title (8ms)
```

---

### 7.2 Pruebas funcionales de integración

Las siguientes pruebas verifican el funcionamiento end-to-end del sistema completo con todos los contenedores corriendo.

#### Prueba 1: Resolución DNS de tipo Regular (Round-Robin)

**Objetivo:** Verificar que múltiples queries al mismo dominio retornan IPs en rotación.

**Pasos:**
1. Crear un registro de tipo `Regular` con dos IPs: `10.0.0.1` y `10.0.0.2`
2. Ejecutar tres queries seguidas

```bash
nslookup test-regular.com 127.0.0.1
nslookup test-regular.com 127.0.0.1
nslookup test-regular.com 127.0.0.1
```

**Resultado esperado:** Las respuestas alternan entre `10.0.0.1` y `10.0.0.2`.

---

#### Prueba 2: Resolución DNS de tipo Geo

**Objetivo:** Verificar que el sistema devuelve la IP correspondiente al país del cliente.

**Pasos:**
1. Crear registro `geo-test.com` con `10.0.0.1` para `CR` y `10.0.0.2` para `US`
2. Agregar la IP del cliente en la tabla IP → País con código `CR`
3. Consultar el dominio

```bash
nslookup geo-test.com 127.0.0.1
```

**Resultado esperado:** Retorna `10.0.0.1` (la IP asignada a Costa Rica).

---

#### Prueba 3: Forward de registros no existentes

**Objetivo:** Verificar que dominios no registrados son resueltos por el DNS público.

**Pasos:**
```bash
nslookup google.com 127.0.0.1
```

**Resultado esperado:** El Interceptor reenvía la query a `8.8.8.8` y retorna la respuesta real de Google.

---

#### Prueba 4: Forward de queries no-A/AAAA

**Objetivo:** Verificar que queries MX y TXT se reenvían correctamente.

```bash
nslookup -type=MX gmail.com 127.0.0.1
nslookup -type=TXT google.com 127.0.0.1
```

**Resultado esperado:** Respuestas válidas reenviadas desde el DNS público.

---

#### Prueba 5: Health Checker actualiza estado de un registro

**Objetivo:** Verificar que el Health Checker detecta un servicio caído y actualiza el registro.

**Pasos:**
1. Agregar un HTTP check para un servicio que responde en `http://10.0.0.1/health`
2. Detener el servicio en `10.0.0.1`
3. Esperar un ciclo del Health Checker (`CYCLE_INTERVAL` segundos)
4. Consultar el registro

```bash
curl "http://localhost:8080/api/get_records" | python3 -m json.tool
```

**Resultado esperado:** El campo `healthy` de la entrada `10.0.0.1` cambia a `false`.

**Resultado observado:**

![Health Checker — ciclo de verificación](imgs/health_checkers.png)

El ciclo muestra dos escenarios simultáneos:

- **Caso exitoso:** `roundtrip.example.com`, `regular.example.com` y `geo.example.com` obtienen 4/4 votos UP. Los 4 workers confirman que los servicios responden correctamente vía TCP o HTTP.
- **Caso fallido:** `wikipedia.com` obtiene 0/4 votos UP. El puerto 53 TCP no está abierto en ese servidor, por lo que todos los workers reportan `Connection refused`. La mayoría simple (0 > 4/2 = false) marca el servicio como DOWN.

---

#### Prueba 6: Verificación del API con Postman/curl

**Objetivo:** Verificar flujo completo de login y CRUD de registros.

```bash
# Login
curl -X POST http://localhost:8080/api/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"secret"}' -v

# Agregar registro
curl -X POST "http://localhost:8080/api/add_record?username=admin&auth_token=TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"prueba.local","ttl":60,"class":1,"type":"A","custom":"Regular","data":[{"data":"192.168.1.1","healthy":true,"values":{"regular":0}}]}'

# Verificar registro
curl "http://localhost:8080/api/get_records"

# Eliminar registro
curl -X DELETE "http://localhost:8080/api/delete_record?username=admin&auth_token=TOKEN&name=prueba.local"
```

**Resultado esperado:** El registro se crea, aparece en el listado y se elimina correctamente.

---

#### Prueba 7: Registro de tipo Weight

**Objetivo:** Verificar distribución ponderada.

**Pasos:**
1. Crear registro `weight-test.com` con:
   - `10.0.0.1`, weight=70
   - `10.0.0.2`, weight=30
2. Ejecutar 100 queries y contar respuestas

```bash
for i in $(seq 1 100); do
  nslookup weight-test.com 127.0.0.1 | grep "Address" | tail -1
done | sort | uniq -c
```

**Resultado esperado:** Aproximadamente 70 respuestas con `10.0.0.1` y 30 con `10.0.0.2`.

---

#### Prueba 8: Concurrencia del Interceptor

**Objetivo:** Verificar que el Interceptor maneja múltiples queries simultáneas sin errors.

```bash
for i in $(seq 1 20); do
  nslookup test-regular.com 127.0.0.1 &
done
wait
```

**Resultado esperado:** Todas las 20 queries obtienen respuesta válida sin timeouts ni errores.

---

## 8. Recomendaciones

1. **Iniciar la DNS API antes que los demás servicios.** El Interceptor y el Health Checker dependen de la API para funcionar. Si la API no está lista cuando arrancan, fallarán silenciosamente. En producción con Docker Compose se puede usar `depends_on` con `condition: service_healthy`.

2. **Liberar el puerto 53 en el host antes de iniciar el Interceptor.** En Linux, `systemd-resolved` ocupa el puerto 53 por defecto. Deshabilitarlo con `sudo systemctl stop systemd-resolved` antes de correr el contenedor. En Windows, verificar que ningún servicio DNS local esté activo.

3. **Usar `nslookup` con servidor explícito durante el desarrollo.** El comando `nslookup dominio.com 127.0.0.1` especifica que use el Interceptor local en lugar del DNS del sistema, evitando confusión con caché del OS.

4. **Poblar la tabla IP → País antes de usar registros Geo o RoundTrip.** Si el sistema no puede determinar el país de una IP de cliente, el routing geográfico fallará o elegirá aleatoriamente. Agregar rangos de IPs de prueba a través de la UI o la API antes de las pruebas.

5. **Configurar múltiples workers en el Health Checker para resultados de RoundTrip confiables.** El tipo RoundTrip necesita mediciones de latencia desde diferentes ubicaciones para funcionar correctamente. Con un solo worker, todos los registros de todos los países recibirán la misma latencia.

6. **No guardar credenciales en los archivos `.env` del repositorio.** El `FIREBASE_SA_JSON` contiene credenciales sensibles. Agregar `*.env` al `.gitignore` y distribuir las credenciales por un canal seguro (gestor de secretos, variables de CI/CD).

7. **Usar el endpoint `/api/exists` para validar antes de hacer resolución completa.** Si el dominio no existe, el Interceptor evita hacer una llamada adicional a `/api/get_records` gracias al chequeo previo con `/api/exists`, reduciendo la latencia percibida.

8. **Monitorear los logs del Health Checker para ajustar `CYCLE_INTERVAL`.** El intervalo por defecto es 600 segundos (10 minutos). En ambientes de desarrollo o prueba, reducirlo a 30-60 segundos para ver actualizaciones de salud más rápidamente.

9. **Verificar que las IPs en los registros Geo/RoundTrip coincidan con las IPs monitoreadas por el Health Checker.** Si el Health Checker monitorea `10.0.0.1` pero el registro DNS usa `10.0.0.1:80`, habrá desincronización en el campo `healthy`. Las IPs deben ser exactamente iguales en ambas configuraciones.

10. **Rust para el Interceptor garantiza alta concurrencia sin gestión manual de threads.** El modelo async de Tokio con `tokio::spawn` por cada request UDP es significativamente más eficiente en memoria que un modelo de thread-por-conexión en C++. Para cargas altas, no es necesario ajustar un pool de threads.

11. **La penalización (`penalty_ms`) en los workers del Health Checker simula latencia geográfica real.** En un despliegue real, los Health Checkers estarían en diferentes regiones y medirían RTT real. La penalización permite probar el comportamiento RoundTrip en un entorno local donde todos los workers están en la misma máquina.

12. **Usar Docker multi-stage builds mantiene las imágenes pequeñas.** La imagen final del Interceptor Rust (~70MB) no incluye el compilador de Rust (~2GB). Esto es crítico para deployment rápido y menor superficie de ataque en producción.

13. **Para debugging de paquetes DNS, usar Wireshark.** Filtrar con `udp.port == 53` para ver las queries que llegan al Interceptor y verificar que el formato de las respuestas es RFC1035 válido.

---

## 9. Conclusiones

1. **Rust es una elección acertada para el Interceptor DNS.** El modelo de ownership de Rust elimina errores de memoria (buffer overflows, use-after-free) que son críticos en servidores de red. Tokio provee concurrencia async con overhead mínimo, ideal para un servidor UDP de alta frecuencia.

2. **La separación entre Interceptor y API simplifica la lógica de cada componente.** El Interceptor solo maneja el protocolo DNS (parsing, routing, construcción de respuestas), mientras la API maneja la persistencia y la lógica de negocio. Este desacoplamiento permite desarrollar y probar cada pieza independientemente.

3. **Firebase Firestore como base de datos simplifica el deployment inicial.** No requiere gestionar un servidor de base de datos, provee replicación automática y un SDK robusto para Go. La limitación es el costo a escala y la latencia adicional versus una base de datos local.

4. **El uso de archivos MMDB de MaxMind para geolocalización es una solución robusta y offline.** A diferencia de APIs externas de geolocalización, el MMDB se descarga una sola vez al inicio y las consultas son locales (microsegundos), sin dependencia de servicios externos durante la operación normal.

5. **La arquitectura de votación del Health Checker es resiliente a falsos positivos.** Un solo worker que falla al conectar (por problemas de red transitorios) no marca el servicio como unhealthy. La mayoría simple asegura que se necesita al menos mitad+1 de los workers para cambiar el estado.

6. **El BASE64 para transportar paquetes DNS entre Interceptor y API es simple y efectivo.** Permite enviar binario arbitrario en cuerpos HTTP JSON sin problemas de encoding, a costa de un ~33% de overhead en tamaño. Para paquetes DNS pequeños (<512 bytes), este overhead es irrelevante.

7. **Angular con componentes standalone (sin NgModules) reduce la complejidad de la UI.** La API moderna de Angular elimina boilerplate sin perder las ventajas del framework: inyección de dependencias, routing, forms reactivos. Tailwind CSS complementa esto evitando CSS personalizado.

8. **Docker multi-stage builds son esenciales para imágenes de producción.** La imagen de Go pasa de ~1GB (con herramientas de build) a ~20MB (solo el binario estático en Alpine). La imagen de Rust reduce de ~2GB a ~70MB. Esto impacta directamente el tiempo de deploy y el costo de almacenamiento de imágenes.

9. **La configuración por variables de entorno permite el mismo código en dev y producción.** Los URLs de la API, credenciales de Firebase, y parámetros del Health Checker se inyectan externamente. Cambiar de un ambiente a otro solo requiere cambiar el `.env`, no recompilar.

10. **Los tipos de registro cubren los casos de uso más comunes de balanceo de carga DNS.** Regular (round-robin) es el más simple y predecible. Weight permite priorizar servidores más potentes. Geo y RoundTrip dan proximidad geográfica, que es el factor más importante para latencia percibida por el usuario final.

11. **El sistema demuestra que DNS puede ser más que un directorio estático.** DNS con routing inteligente, health checking y geolocalización es la base de cómo servicios globales como Cloudflare, AWS Route 53 y Akamai dirigen el tráfico. Este proyecto implementa los mismos principios a escala académica.

12. **El Health Checker mide RTT real, no solo conectividad.** Más allá de verificar si un servicio está "vivo", mide el tiempo de respuesta. Esto es la base del tipo RoundTrip: no solo se prefiere el servidor más cercano geográficamente, sino el que tiene menor latencia real medida, que puede diferir de la proximidad física.

13. **La comunicación HTTP entre Interceptor y API introduce latencia en la resolución DNS.** Cada query DNS estándar requiere al menos 2 llamadas HTTP (exists + get_record). Esto es aceptable para un sistema académico, pero en producción se implementaría caché local en el Interceptor para reducir llamadas repetidas.
