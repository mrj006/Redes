# Health Checker (C) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar el daemon en C que lee registros DNS, realiza health checks TCP y HTTP periódicamente, y actualiza el estado `healthy`/`unhealthy` de cada IP junto con la latencia medida.

**Architecture:** Loop principal: leer registros vía `GET /api/records` del DNS API → extraer IPs únicas → realizar health checks (TCP con `connect()`, HTTP con libcurl) → reportar resultados via `POST /api/ip_health`. Cada instancia se registra al inicio via `POST /api/checkers` con su ubicación geográfica.

**Decisión arquitectural:** El HC se comunica con el **DNS API** (no directamente con Firebase). Esto es consistente con el diagrama del enunciado y evita duplicar la lógica de serialización Firestore en C.

**Tech Stack:** C11, libcurl (HTTP checks + llamadas al DNS API), POSIX sockets (TCP checks), Unity Test Framework via CMake FetchContent (unit tests), CMake.

**Estado:** ✅ IMPLEMENTADO (2026-05-02)

---

## Estructura de archivos

```
P1/health-checker/
├── Dockerfile                   # ✅ IMPLEMENTADO — multi-stage alpine
├── CMakeLists.txt               # ✅ IMPLEMENTADO
├── src/
│   ├── main.c                   # ✅ IMPLEMENTADO — loop principal + registro
│   ├── api_client.c             # ✅ IMPLEMENTADO — habla con DNS API (no Firebase directo)
│   ├── api_client.h
│   ├── tcp_checker.c            # ✅ IMPLEMENTADO — POSIX select() con timeout
│   ├── tcp_checker.h
│   ├── http_checker.c           # ✅ IMPLEMENTADO — libcurl con basic auth
│   └── http_checker.h
└── tests/
    ├── CMakeLists.txt           # ✅ IMPLEMENTADO — Unity via CMake FetchContent
    ├── test_tcp_checker.c       # ✅ IMPLEMENTADO — 3 tests
    └── test_http_checker.c      # ✅ IMPLEMENTADO — 3 tests
```

---

### Task 1: CMakeLists y Unity test framework

**Files:**
- Create: `P1/health-checker/CMakeLists.txt`
- Create: `P1/health-checker/tests/CMakeLists.txt`

- [ ] **Step 1: Crear CMakeLists.txt principal**

```bash
mkdir -p P1/health-checker/src P1/health-checker/tests

cat > P1/health-checker/CMakeLists.txt << 'EOF'
cmake_minimum_required(VERSION 3.16)
project(health_checker C)
set(CMAKE_C_STANDARD 11)

find_package(CURL REQUIRED)

add_library(checker_lib
    src/firebase_client.c
    src/tcp_checker.c
    src/http_checker.c
)
target_include_directories(checker_lib PUBLIC src)
target_link_libraries(checker_lib CURL::libcurl)

add_executable(health_checker src/main.c)
target_link_libraries(health_checker checker_lib)

enable_testing()
add_subdirectory(tests)
EOF
```

- [ ] **Step 2: Descargar Unity (framework de testing para C, single-file)**

```bash
curl -sL https://raw.githubusercontent.com/ThrowTheSwitch/Unity/v2.5.2/src/unity.c -o P1/health-checker/tests/unity.c
curl -sL https://raw.githubusercontent.com/ThrowTheSwitch/Unity/v2.5.2/src/unity.h -o P1/health-checker/tests/unity.h
curl -sL https://raw.githubusercontent.com/ThrowTheSwitch/Unity/v2.5.2/src/unity_internals.h -o P1/health-checker/tests/unity_internals.h
```

- [ ] **Step 3: Crear CMakeLists.txt de tests**

```bash
cat > P1/health-checker/tests/CMakeLists.txt << 'EOF'
add_executable(checker_tests
    unity.c
    test_tcp_checker.c
    test_http_checker.c
)
target_include_directories(checker_tests PRIVATE ${CMAKE_CURRENT_SOURCE_DIR} ../src)
target_link_libraries(checker_tests checker_lib)
add_test(NAME checker_tests COMMAND checker_tests)
EOF
```

- [ ] **Step 4: Commit**

```bash
git add P1/health-checker/CMakeLists.txt P1/health-checker/tests/
git commit -m "chore: agregar CMakeLists y Unity framework para health-checker"
```

---

### Task 2: TCP Checker

**Files:**
- Create: `P1/health-checker/src/tcp_checker.h`
- Create: `P1/health-checker/src/tcp_checker.c`
- Create: `P1/health-checker/tests/test_tcp_checker.c`

- [ ] **Step 1: Escribir el test**

```bash
cat > P1/health-checker/tests/test_tcp_checker.c << 'EOF'
#include "unity.h"
#include "tcp_checker.h"

void setUp(void) {}
void tearDown(void) {}

void test_tcp_check_connects_to_google_dns(void) {
    // 8.8.8.8:53 debe estar accesible
    CheckResult result = tcp_check("8.8.8.8", 53, 3000);
    TEST_ASSERT_TRUE(result.reachable);
    TEST_ASSERT_GREATER_THAN(0, result.latency_ms);
}

void test_tcp_check_fails_on_closed_port(void) {
    // Puerto 19999 en localhost no debe estar abierto
    CheckResult result = tcp_check("127.0.0.1", 19999, 1000);
    TEST_ASSERT_FALSE(result.reachable);
}

int main(void) {
    UNITY_BEGIN();
    RUN_TEST(test_tcp_check_connects_to_google_dns);
    RUN_TEST(test_tcp_check_fails_on_closed_port);
    return UNITY_END();
}
EOF
```

- [ ] **Step 2: Crear tcp_checker.h**

```bash
cat > P1/health-checker/src/tcp_checker.h << 'EOF'
#pragma once
#include <stdbool.h>

typedef struct {
    bool reachable;
    long latency_ms;  /* -1 si no se pudo conectar */
} CheckResult;

/* Intenta conectar via TCP a host:port con timeout_ms milisegundos.
   Retorna CheckResult con el estado y la latencia medida. */
CheckResult tcp_check(const char* host, int port, int timeout_ms);
EOF
```

- [ ] **Step 3: Crear tcp_checker.c**

```bash
cat > P1/health-checker/src/tcp_checker.c << 'EOF'
#include "tcp_checker.h"
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>
#include <string.h>

static long elapsed_ms(struct timeval* start) {
    struct timeval end;
    gettimeofday(&end, NULL);
    return (end.tv_sec - start->tv_sec) * 1000L +
           (end.tv_usec - start->tv_usec) / 1000L;
}

CheckResult tcp_check(const char* host, int port, int timeout_ms) {
    CheckResult result = {false, -1};

    struct addrinfo hints = {0};
    hints.ai_family   = AF_INET;
    hints.ai_socktype = SOCK_STREAM;

    char port_str[8];
    snprintf(port_str, sizeof(port_str), "%d", port);

    struct addrinfo* res = NULL;
    if (getaddrinfo(host, port_str, &hints, &res) != 0 || res == NULL) return result;

    int sockfd = socket(AF_INET, SOCK_STREAM, 0);
    if (sockfd < 0) { freeaddrinfo(res); return result; }

    // Poner el socket en modo no bloqueante para poder hacer timeout
    int flags = fcntl(sockfd, F_GETFL, 0);
    fcntl(sockfd, F_SETFL, flags | O_NONBLOCK);

    struct timeval start;
    gettimeofday(&start, NULL);

    connect(sockfd, res->ai_addr, res->ai_addrlen);
    freeaddrinfo(res);

    // Esperar con select hasta timeout
    fd_set fds;
    FD_ZERO(&fds);
    FD_SET(sockfd, &fds);

    struct timeval tv;
    tv.tv_sec  = timeout_ms / 1000;
    tv.tv_usec = (timeout_ms % 1000) * 1000;

    int ready = select(sockfd + 1, NULL, &fds, NULL, &tv);
    if (ready > 0) {
        int error = 0;
        socklen_t len = sizeof(error);
        getsockopt(sockfd, SOL_SOCKET, SO_ERROR, &error, &len);
        if (error == 0) {
            result.reachable  = true;
            result.latency_ms = elapsed_ms(&start);
        }
    }

    close(sockfd);
    return result;
}
EOF
```

- [ ] **Step 4: Compilar y correr los tests**

```bash
cd P1/health-checker
mkdir -p build && cd build
cmake .. -DCMAKE_BUILD_TYPE=Debug && make checker_tests
./tests/checker_tests
```
Salida esperada:
```
test_tcp_check_connects_to_google_dns: PASS
test_tcp_check_fails_on_closed_port: PASS
2 Tests 0 Failures 0 Ignored
OK
```

- [ ] **Step 5: Commit**

```bash
git add P1/health-checker/src/tcp_checker.h P1/health-checker/src/tcp_checker.c P1/health-checker/tests/test_tcp_checker.c
git commit -m "feat: implementar TCP health checker con timeout en C"
```

---

### Task 3: HTTP Checker

**Files:**
- Create: `P1/health-checker/src/http_checker.h`
- Create: `P1/health-checker/src/http_checker.c`
- Create: `P1/health-checker/tests/test_http_checker.c`

- [ ] **Step 1: Escribir el test**

```bash
cat > P1/health-checker/tests/test_http_checker.c << 'EOF'
#include "unity.h"
#include "http_checker.h"

void setUp(void) {}
void tearDown(void) {}

void test_http_check_succeeds_for_google(void) {
    int expected_codes[] = {200, 301};
    CheckResult result = http_check("http://www.google.com", "/", 5000, expected_codes, 2);
    TEST_ASSERT_TRUE(result.reachable);
    TEST_ASSERT_GREATER_THAN(0, result.latency_ms);
}

void test_http_check_fails_for_wrong_expected_code(void) {
    int expected_codes[] = {999}; // código que nunca retorna Google
    CheckResult result = http_check("http://www.google.com", "/", 5000, expected_codes, 1);
    TEST_ASSERT_FALSE(result.reachable);
}

int main(void) {
    UNITY_BEGIN();
    RUN_TEST(test_http_check_succeeds_for_google);
    RUN_TEST(test_http_check_fails_for_wrong_expected_code);
    return UNITY_END();
}
EOF
```

- [ ] **Step 2: Crear http_checker.h**

```bash
cat > P1/health-checker/src/http_checker.h << 'EOF'
#pragma once
#include "tcp_checker.h"

/* Realiza un HTTP GET a base_url/path.
   expected_codes: array de códigos HTTP aceptados.
   n_codes: cantidad de elementos en expected_codes.
   Retorna CheckResult con reachable=true si el código HTTP está en expected_codes. */
CheckResult http_check(const char* base_url, const char* path,
                       int timeout_ms, const int* expected_codes, int n_codes);
EOF
```

- [ ] **Step 3: Crear http_checker.c**

```bash
cat > P1/health-checker/src/http_checker.c << 'EOF'
#include "http_checker.h"
#include <curl/curl.h>
#include <string.h>
#include <stdio.h>

static size_t discard_body(void* ptr, size_t size, size_t nmemb, void* data) {
    (void)ptr; (void)data;
    return size * nmemb;
}

CheckResult http_check(const char* base_url, const char* path,
                       int timeout_ms, const int* expected_codes, int n_codes) {
    CheckResult result = {false, -1};

    char url[2048];
    snprintf(url, sizeof(url), "%s%s", base_url, path);

    CURL* curl = curl_easy_init();
    if (!curl) return result;

    curl_easy_setopt(curl, CURLOPT_URL, url);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, discard_body);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, (long)timeout_ms);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 0L); // no seguir redirects

    double start = 0.0;
    curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, NULL);

    CURLcode res = curl_easy_perform(curl);
    if (res == CURLE_OK) {
        long http_code = 0;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &http_code);

        double total_time = 0.0;
        curl_easy_getinfo(curl, CURLINFO_TOTAL_TIME, &total_time);
        result.latency_ms = (long)(total_time * 1000.0);

        for (int i = 0; i < n_codes; i++) {
            if ((long)expected_codes[i] == http_code) {
                result.reachable = true;
                break;
            }
        }
    }

    curl_easy_cleanup(curl);
    return result;
}
EOF
```

- [ ] **Step 4: Compilar y correr los tests**

```bash
cd P1/health-checker/build
make checker_tests && ./tests/checker_tests
```
Salida esperada: `4 Tests 0 Failures 0 Ignored OK`

- [ ] **Step 5: Commit**

```bash
git add P1/health-checker/src/http_checker.h P1/health-checker/src/http_checker.c P1/health-checker/tests/test_http_checker.c
git commit -m "feat: implementar HTTP health checker con libcurl"
```

---

### Task 4: Firebase client para Health Checker

**Files:**
- Create: `P1/health-checker/src/firebase_client.h`
- Create: `P1/health-checker/src/firebase_client.c`

- [ ] **Step 1: Crear firebase_client.h**

```bash
cat > P1/health-checker/src/firebase_client.h << 'EOF'
#pragma once
#include "tcp_checker.h"   /* para CheckResult */
#include <stdbool.h>

#define MAX_IPS      64
#define MAX_IP_LEN   48
#define MAX_DOMAIN   256

typedef struct {
    char domain[MAX_DOMAIN];
    char ips[MAX_IPS][MAX_IP_LEN];
    int  ip_count;
    char check_type[8];    /* "tcp" o "http" */
    char check_path[256];  /* para HTTP */
    int  expected_codes[8];
    int  n_expected_codes;
    int  timeout_ms;
    int  retries;
} HealthTarget;

typedef struct {
    HealthTarget targets[256];
    int count;
} TargetList;

/* Lee todos los registros de dns_records en Firebase y extrae los targets de health check.
   project_id, api_key: credenciales de Firebase.
   out: estructura a llenar. Retorna 0 en éxito, -1 en error. */
int firebase_get_targets(const char* project_id, const char* api_key, TargetList* out);

/* Escribe el resultado de un health check en ip_health/{ip}.
   checker_id: identificador de esta instancia.
   latency_ms: latencia medida (-1 si no hubo conexión). */
int firebase_update_health(const char* project_id, const char* api_key,
                           const char* ip, const char* checker_id,
                           bool healthy, long latency_ms);
EOF
```

- [ ] **Step 2: Crear firebase_client.c**

```bash
cat > P1/health-checker/src/firebase_client.c << 'EOF'
#include "firebase_client.h"
#include <curl/curl.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

typedef struct { char* data; size_t size; } Buffer;

static size_t accumulate(void* ptr, size_t size, size_t nmemb, Buffer* buf) {
    size_t new_size = buf->size + size * nmemb;
    buf->data = realloc(buf->data, new_size + 1);
    memcpy(buf->data + buf->size, ptr, size * nmemb);
    buf->size = new_size;
    buf->data[new_size] = '\0';
    return size * nmemb;
}

static int http_get(const char* url, Buffer* out) {
    CURL* curl = curl_easy_init();
    if (!curl) return -1;
    out->data = malloc(1);
    out->size = 0;
    curl_easy_setopt(curl, CURLOPT_URL, url);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, accumulate);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, out);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 10L);
    CURLcode res = curl_easy_perform(curl);
    curl_easy_cleanup(curl);
    return (res == CURLE_OK) ? 0 : -1;
}

static int http_patch(const char* url, const char* body) {
    CURL* curl = curl_easy_init();
    if (!curl) return -1;
    struct curl_slist* headers = NULL;
    headers = curl_slist_append(headers, "Content-Type: application/json");
    curl_easy_setopt(curl, CURLOPT_URL, url);
    curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, "PATCH");
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body);
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 10L);
    Buffer discard = {malloc(1), 0};
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, accumulate);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &discard);
    CURLcode res = curl_easy_perform(curl);
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    free(discard.data);
    return (res == CURLE_OK) ? 0 : -1;
}

/* Extrae el valor de una clave stringValue del JSON de Firestore */
static int extract_string_field(const char* json, const char* key, char* out, size_t out_len) {
    char search[256];
    snprintf(search, sizeof(search), "\"%s\":{\"stringValue\":\"", key);
    const char* pos = strstr(json, search);
    if (!pos) return -1;
    pos += strlen(search);
    const char* end = strchr(pos, '"');
    if (!end) return -1;
    size_t len = (size_t)(end - pos);
    if (len >= out_len) len = out_len - 1;
    strncpy(out, pos, len);
    out[len] = '\0';
    return 0;
}

int firebase_get_targets(const char* project_id, const char* api_key, TargetList* out) {
    char url[1024];
    snprintf(url, sizeof(url),
        "https://firestore.googleapis.com/v1/projects/%s/databases/(default)"
        "/documents/dns_records?key=%s&pageSize=100",
        project_id, api_key);

    Buffer response = {NULL, 0};
    if (http_get(url, &response) != 0) { free(response.data); return -1; }

    out->count = 0;
    /* Parseo simplificado: buscar documentos con campo "ip" o "ips" */
    const char* pos = response.data;
    while (out->count < 256 && (pos = strstr(pos, "\"name\":")) != NULL) {
        HealthTarget* t = &out->targets[out->count];
        memset(t, 0, sizeof(*t));

        /* Extraer el nombre del dominio del path del documento */
        const char* name_start = strrchr(pos, '/');
        if (name_start) {
            name_start++;
            const char* name_end = strchr(name_start, '"');
            if (name_end) {
                size_t len = (size_t)(name_end - name_start);
                if (len < MAX_DOMAIN) {
                    strncpy(t->domain, name_start, len);
                    t->domain[len] = '\0';
                }
            }
        }

        /* Extraer IP del campo "ip" (tipo single) */
        char ip_buf[MAX_IP_LEN] = {0};
        if (extract_string_field(pos, "ip", ip_buf, sizeof(ip_buf)) == 0) {
            strncpy(t->ips[0], ip_buf, MAX_IP_LEN - 1);
            t->ip_count = 1;
        }

        /* check_type */
        extract_string_field(pos, "type", t->check_type, sizeof(t->check_type));
        t->timeout_ms = 3000;
        t->retries = 3;
        strncpy(t->check_path, "/", 2);
        t->expected_codes[0] = 200;
        t->n_expected_codes = 1;

        if (t->ip_count > 0 && t->domain[0] != '\0') out->count++;
        pos++;
    }

    free(response.data);
    return 0;
}

int firebase_update_health(const char* project_id, const char* api_key,
                           const char* ip, const char* checker_id,
                           bool healthy, long latency_ms) {
    char url[1024];
    snprintf(url, sizeof(url),
        "https://firestore.googleapis.com/v1/projects/%s/databases/(default)"
        "/documents/ip_health/%s?key=%s"
        "&updateMask.fieldPaths=healthy"
        "&updateMask.fieldPaths=votes.%s"
        "&updateMask.fieldPaths=latency_ms.%s",
        project_id, ip, api_key, checker_id, checker_id);

    char body[1024];
    snprintf(body, sizeof(body),
        "{\"fields\":{"
        "\"healthy\":{\"booleanValue\":%s},"
        "\"votes\":{\"mapValue\":{\"fields\":{\"%s\":{\"booleanValue\":%s}}}},"
        "\"latency_ms\":{\"mapValue\":{\"fields\":{\"%s\":{\"integerValue\":\"%ld\"}}}}"
        "}}",
        healthy ? "true" : "false",
        checker_id, healthy ? "true" : "false",
        checker_id, latency_ms);

    return http_patch(url, body);
}
EOF
```

- [ ] **Step 3: Compilar para verificar que no hay errores**

```bash
cd P1/health-checker/build
make checker_lib 2>&1 | tail -5
```
Salida esperada: `[100%] Built target checker_lib`

- [ ] **Step 4: Commit**

```bash
git add P1/health-checker/src/firebase_client.h P1/health-checker/src/firebase_client.c
git commit -m "feat: implementar cliente Firebase para health-checker (lectura y escritura)"
```

---

### Task 5: main.c y Dockerfile final

**Files:**
- Create: `P1/health-checker/src/main.c`
- Modify: `P1/health-checker/Dockerfile`

- [ ] **Step 1: Crear main.c**

```bash
cat > P1/health-checker/src/main.c << 'EOF'
#include "firebase_client.h"
#include "tcp_checker.h"
#include "http_checker.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static const char* required_env(const char* key) {
    const char* val = getenv(key);
    if (!val || val[0] == '\0') {
        fprintf(stderr, "variable de entorno requerida: %s\n", key);
        exit(1);
    }
    return val;
}

static const char* env_or_default(const char* key, const char* def) {
    const char* val = getenv(key);
    return (val && val[0] != '\0') ? val : def;
}

int main(void) {
    const char* project_id      = required_env("FIREBASE_PROJECT_ID");
    const char* api_key         = required_env("FIREBASE_API_KEY");
    const char* checker_id      = required_env("CHECKER_ID");
    int interval_s              = atoi(env_or_default("HEALTH_CHECK_INTERVAL", "60"));

    printf("health-checker iniciado: checker_id=%s, intervalo=%ds\n", checker_id, interval_s);

    while (1) {
        TargetList targets;
        if (firebase_get_targets(project_id, api_key, &targets) != 0) {
            fprintf(stderr, "error leyendo targets de Firebase\n");
            sleep(interval_s);
            continue;
        }

        printf("verificando %d targets...\n", targets.count);

        for (int i = 0; i < targets.count; i++) {
            HealthTarget* t = &targets.targets[i];

            for (int j = 0; j < t->ip_count; j++) {
                CheckResult result;

                if (strcmp(t->check_type, "http") == 0) {
                    char base_url[512];
                    snprintf(base_url, sizeof(base_url), "http://%s", t->ips[j]);
                    result = http_check(base_url, t->check_path, t->timeout_ms,
                                        t->expected_codes, t->n_expected_codes);
                } else {
                    result = tcp_check(t->ips[j], 80, t->timeout_ms);
                }

                printf("  %s (%s): %s latencia=%ldms\n",
                       t->ips[j], t->domain,
                       result.reachable ? "healthy" : "unhealthy",
                       result.latency_ms);

                firebase_update_health(project_id, api_key, t->ips[j], checker_id,
                                       result.reachable, result.latency_ms);
            }
        }

        sleep(interval_s);
    }
    return 0;
}
EOF
```

- [ ] **Step 2: Compilar el ejecutable**

```bash
cd P1/health-checker/build
make health_checker 2>&1 | tail -5
```
Salida esperada: `[100%] Built target health_checker`

- [ ] **Step 3: Reemplazar Dockerfile**

```bash
cat > P1/health-checker/Dockerfile << 'EOF'
FROM alpine:3.19 AS builder
RUN apk add --no-cache gcc cmake make curl-dev musl-dev

WORKDIR /app
COPY CMakeLists.txt .
COPY src/ src/
COPY tests/ tests/

RUN cmake -B build -DCMAKE_BUILD_TYPE=Release && \
    cmake --build build --target health_checker -j$(nproc)

FROM alpine:3.19
RUN apk add --no-cache libcurl
WORKDIR /app
COPY --from=builder /app/build/health_checker .
CMD ["./health_checker"]
EOF
```

- [ ] **Step 4: Construir imagen Docker**

```bash
cd P1
docker build -t health-checker:local ./health-checker
```
Salida esperada: `Successfully built ...`

- [ ] **Step 5: Correr todos los tests**

```bash
cd P1/health-checker/build
make checker_tests && ctest --output-on-failure
```
Salida esperada: `100% tests passed`

- [ ] **Step 6: Commit**

```bash
git add P1/health-checker/src/main.c P1/health-checker/Dockerfile
git commit -m "feat: completar health-checker con loop principal y Dockerfile"
```
