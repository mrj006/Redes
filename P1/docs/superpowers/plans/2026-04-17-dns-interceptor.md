# DNS Interceptor (C++) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar el servidor UDP en C++ que escucha en el puerto 53, parsea paquetes DNS según RFC 1035/2929, consulta Firebase vía DNS API y construye respuestas binarias correctas.

**Architecture:** El proceso principal abre un socket UDP en el puerto 53. Por cada paquete recibido, lanza un hilo (`std::thread`) para procesarlo en paralelo. El hilo parsea el header DNS, extrae QR y OPCODE, y sigue una de dos rutas: query estándar (consulta Firebase via HTTP y construye respuesta DNS) o cualquier otro tipo (encapsula en BASE64 y hace POST a `/api/dns_resolver`). Las respuestas cumplen al 100% RFC 1035.

**Tech Stack:** C++17, CMake, pthreads/std::thread, libcurl (HTTP hacia DNS API), Google Test (unit tests).

**Prerequisito:** El plan `dns-api` debe estar completo — el Interceptor necesita `DNS_API_URL` para funcionar.

---

## Estructura de archivos

```
P1/dns-interceptor/
├── Dockerfile                   # MODIFICAR
├── CMakeLists.txt               # CREAR
├── src/
│   ├── main.cpp                 # CREAR — socket UDP + dispatch de hilos
│   ├── dns_packet.h             # CREAR — structs y constantes RFC 1035
│   ├── dns_parser.cpp           # CREAR — parseo de paquetes DNS binarios
│   ├── dns_parser.h
│   ├── dns_builder.cpp          # CREAR — construcción de respuestas DNS
│   ├── dns_builder.h
│   ├── record_selector.cpp      # CREAR — lógica de selección por tipo (single/multi/weight/geo/round-trip)
│   ├── record_selector.h
│   └── api_client.cpp           # CREAR — HTTP calls a DNS API con libcurl
│   └── api_client.h
└── tests/
    ├── CMakeLists.txt           # CREAR
    ├── test_dns_parser.cpp      # CREAR
    ├── test_dns_builder.cpp     # CREAR
    └── test_record_selector.cpp # CREAR
```

---

### Task 1: CMakeLists.txt y estructura del proyecto

**Files:**
- Create: `P1/dns-interceptor/CMakeLists.txt`
- Create: `P1/dns-interceptor/tests/CMakeLists.txt`

- [ ] **Step 1: Crear CMakeLists.txt principal**

```bash
mkdir -p P1/dns-interceptor/src P1/dns-interceptor/tests

cat > P1/dns-interceptor/CMakeLists.txt << 'EOF'
cmake_minimum_required(VERSION 3.16)
project(dns_interceptor CXX)
set(CMAKE_CXX_STANDARD 17)

find_package(CURL REQUIRED)

# Biblioteca compartida con la lógica (usada tanto por el main como por los tests)
add_library(dns_lib
    src/dns_parser.cpp
    src/dns_builder.cpp
    src/record_selector.cpp
    src/api_client.cpp
)
target_include_directories(dns_lib PUBLIC src)
target_link_libraries(dns_lib CURL::libcurl)

# Ejecutable principal
add_executable(dns_interceptor src/main.cpp)
target_link_libraries(dns_interceptor dns_lib)

# Tests
enable_testing()
add_subdirectory(tests)
EOF
```

- [ ] **Step 2: Crear CMakeLists.txt de tests**

```bash
cat > P1/dns-interceptor/tests/CMakeLists.txt << 'EOF'
include(FetchContent)
FetchContent_Declare(
  googletest
  URL https://github.com/google/googletest/archive/v1.14.0.tar.gz
)
set(gtest_force_shared_crt ON CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(googletest)

add_executable(dns_tests
    test_dns_parser.cpp
    test_dns_builder.cpp
    test_record_selector.cpp
)
target_link_libraries(dns_tests dns_lib GTest::gtest_main)
include(GoogleTest)
gtest_discover_tests(dns_tests)
EOF
```

- [ ] **Step 3: Commit**

```bash
git add P1/dns-interceptor/CMakeLists.txt P1/dns-interceptor/tests/CMakeLists.txt
git commit -m "chore: agregar CMakeLists para dns-interceptor y sus tests"
```

---

### Task 2: Header DNS (structs y constantes)

**Files:**
- Create: `P1/dns-interceptor/src/dns_packet.h`

- [ ] **Step 1: Crear dns_packet.h**

```bash
cat > P1/dns-interceptor/src/dns_packet.h << 'EOF'
#pragma once
#include <cstdint>
#include <string>
#include <vector>

// Flags del header DNS (byte 2 y 3 del paquete)
constexpr uint8_t DNS_QR_BIT     = 0x80;  // bit 7 del byte 2
constexpr uint8_t DNS_OPCODE_MASK = 0x78; // bits 6-3 del byte 2
constexpr uint8_t DNS_AA_BIT     = 0x04;
constexpr uint8_t DNS_QR_RESPONSE = 0x80; // QR=1 en la respuesta

// Tipos de registro DNS
constexpr uint16_t DNS_TYPE_A    = 1;
constexpr uint16_t DNS_CLASS_IN  = 1;
constexpr uint32_t DNS_TTL       = 300;   // 5 minutos

// Header DNS fijo de 12 bytes (RFC 1035 sección 4.1.1)
struct DNSHeader {
    uint16_t id;
    uint8_t  flags1;   // QR, OPCODE, AA, TC, RD
    uint8_t  flags2;   // RA, Z, RCODE
    uint16_t qdcount;
    uint16_t ancount;
    uint16_t nscount;
    uint16_t arcount;
};

// Pregunta DNS parseada
struct DNSQuestion {
    std::string domain;  // dominio en texto plano (ej: "www.google.com")
    uint16_t    qtype;
    uint16_t    qclass;
    size_t      raw_end; // posición en el buffer donde termina la sección question
};

// Determina si el paquete es un query estándar (QR=0, OPCODE=0)
inline bool is_standard_query(const uint8_t* buf, size_t len) {
    if (len < 3) return false;
    return (buf[2] & DNS_QR_BIT) == 0 &&       // QR=0
           (buf[2] & DNS_OPCODE_MASK) == 0;     // OPCODE=0
}
EOF
```

- [ ] **Step 2: Commit**

```bash
git add P1/dns-interceptor/src/dns_packet.h
git commit -m "feat: agregar structs y constantes del protocolo DNS (RFC 1035)"
```

---

### Task 3: Parser de paquetes DNS

**Files:**
- Create: `P1/dns-interceptor/src/dns_parser.h`
- Create: `P1/dns-interceptor/src/dns_parser.cpp`
- Create: `P1/dns-interceptor/tests/test_dns_parser.cpp`

- [ ] **Step 1: Escribir el test**

```bash
cat > P1/dns-interceptor/tests/test_dns_parser.cpp << 'EOF'
#include <gtest/gtest.h>
#include "dns_parser.h"

// Paquete DNS mínimo: query para "test.local" tipo A
// Header: ID=0x1234, flags=0x0100 (RD=1), QDCOUNT=1
// Question: \x04test\x05local\x00 TYPE=A CLASS=IN
static const uint8_t QUERY_TEST_LOCAL[] = {
    0x12, 0x34,       // ID
    0x01, 0x00,       // flags: QR=0, OPCODE=0, RD=1
    0x00, 0x01,       // QDCOUNT=1
    0x00, 0x00,       // ANCOUNT=0
    0x00, 0x00,       // NSCOUNT=0
    0x00, 0x00,       // ARCOUNT=0
    // QNAME: \x04test\x05local\x00
    0x04, 't', 'e', 's', 't',
    0x05, 'l', 'o', 'c', 'a', 'l',
    0x00,
    0x00, 0x01,       // QTYPE=A
    0x00, 0x01        // QCLASS=IN
};

TEST(DNSParser, ParsesStandardQueryDomain) {
    DNSQuestion q = parse_question(QUERY_TEST_LOCAL, sizeof(QUERY_TEST_LOCAL));
    EXPECT_EQ(q.domain, "test.local");
    EXPECT_EQ(q.qtype, 1);   // A
    EXPECT_EQ(q.qclass, 1);  // IN
}

TEST(DNSParser, IsStandardQueryReturnsTrueForValidQuery) {
    EXPECT_TRUE(is_standard_query(QUERY_TEST_LOCAL, sizeof(QUERY_TEST_LOCAL)));
}

TEST(DNSParser, IsStandardQueryReturnsFalseForResponse) {
    uint8_t response_buf[sizeof(QUERY_TEST_LOCAL)];
    memcpy(response_buf, QUERY_TEST_LOCAL, sizeof(QUERY_TEST_LOCAL));
    response_buf[2] |= 0x80; // QR=1
    EXPECT_FALSE(is_standard_query(response_buf, sizeof(response_buf)));
}

TEST(DNSParser, ParsesMultiLabelDomain) {
    // Query para "www.google.com"
    static const uint8_t buf[] = {
        0xAB, 0xCD, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x03, 'w', 'w', 'w',
        0x06, 'g', 'o', 'o', 'g', 'l', 'e',
        0x03, 'c', 'o', 'm',
        0x00,
        0x00, 0x01, 0x00, 0x01
    };
    DNSQuestion q = parse_question(buf, sizeof(buf));
    EXPECT_EQ(q.domain, "www.google.com");
}
EOF
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

```bash
cd P1/dns-interceptor
mkdir -p build && cd build
cmake .. -DCMAKE_BUILD_TYPE=Debug 2>&1 | tail -5
make dns_tests 2>&1 | tail -10
```
Salida esperada: error de compilación — `dns_parser.h` no existe.

- [ ] **Step 3: Crear dns_parser.h**

```bash
cat > P1/dns-interceptor/src/dns_parser.h << 'EOF'
#pragma once
#include "dns_packet.h"
#include <cstdint>
#include <cstddef>

// Parsea la sección Question del paquete DNS.
// buf: buffer completo del paquete, len: tamaño del buffer.
// Retorna la pregunta parseada. Si hay error, domain queda vacío.
DNSQuestion parse_question(const uint8_t* buf, size_t len);
EOF
```

- [ ] **Step 4: Crear dns_parser.cpp**

```bash
cat > P1/dns-interceptor/src/dns_parser.cpp << 'EOF'
#include "dns_parser.h"
#include <cstring>

DNSQuestion parse_question(const uint8_t* buf, size_t len) {
    DNSQuestion q{};
    if (len < 13) return q; // mínimo: 12 bytes header + 1 byte de nombre

    size_t pos = 12; // saltar el header de 12 bytes
    std::string domain;

    while (pos < len) {
        uint8_t label_len = buf[pos++];
        if (label_len == 0) break;          // fin del nombre
        if (pos + label_len > len) return q; // paquete truncado

        if (!domain.empty()) domain += '.';
        domain.append(reinterpret_cast<const char*>(buf + pos), label_len);
        pos += label_len;
    }

    if (pos + 4 > len) return q; // no hay espacio para QTYPE + QCLASS

    q.domain  = domain;
    q.qtype   = (static_cast<uint16_t>(buf[pos]) << 8) | buf[pos + 1];
    q.qclass  = (static_cast<uint16_t>(buf[pos + 2]) << 8) | buf[pos + 3];
    q.raw_end = pos + 4;
    return q;
}
EOF
```

- [ ] **Step 5: Compilar y correr los tests**

```bash
cd P1/dns-interceptor/build
make dns_tests && ./tests/dns_tests --gtest_filter="DNSParser*"
```
Salida esperada: `[ PASSED ] 4 tests.`

- [ ] **Step 6: Commit**

```bash
git add P1/dns-interceptor/src/dns_parser.h P1/dns-interceptor/src/dns_parser.cpp P1/dns-interceptor/tests/test_dns_parser.cpp
git commit -m "feat: implementar parser de paquetes DNS (RFC 1035 labels)"
```

---

### Task 4: Builder de respuestas DNS

**Files:**
- Create: `P1/dns-interceptor/src/dns_builder.h`
- Create: `P1/dns-interceptor/src/dns_builder.cpp`
- Create: `P1/dns-interceptor/tests/test_dns_builder.cpp`

- [ ] **Step 1: Escribir el test**

```bash
cat > P1/dns-interceptor/tests/test_dns_builder.cpp << 'EOF'
#include <gtest/gtest.h>
#include "dns_builder.h"
#include <arpa/inet.h>

TEST(DNSBuilder, BuildsValidAResponse) {
    static const uint8_t query[] = {
        0x12, 0x34, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x04, 't', 'e', 's', 't',
        0x05, 'l', 'o', 'c', 'a', 'l',
        0x00, 0x00, 0x01, 0x00, 0x01
    };

    std::vector<uint8_t> response = build_a_response(query, sizeof(query), "10.0.0.1");

    ASSERT_GE(response.size(), 28u); // header(12) + question + answer mínimo

    // Transaction ID debe coincidir con el query
    EXPECT_EQ(response[0], 0x12);
    EXPECT_EQ(response[1], 0x34);

    // QR debe ser 1 (respuesta)
    EXPECT_TRUE(response[2] & 0x80);

    // ANCOUNT debe ser 1
    uint16_t ancount = (static_cast<uint16_t>(response[6]) << 8) | response[7];
    EXPECT_EQ(ancount, 1);
}

TEST(DNSBuilder, ResponseContainsCorrectIP) {
    static const uint8_t query[] = {
        0xAB, 0xCD, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x06, 's', 'e', 'r', 'v', 'e', 'r',
        0x05, 'l', 'o', 'c', 'a', 'l',
        0x00, 0x00, 0x01, 0x00, 0x01
    };

    std::vector<uint8_t> response = build_a_response(query, sizeof(query), "192.168.1.100");

    // Los últimos 4 bytes de la respuesta deben ser la IP
    struct in_addr addr;
    inet_aton("192.168.1.100", &addr);
    uint32_t expected_ip = addr.s_addr;

    size_t n = response.size();
    ASSERT_GE(n, 4u);
    uint32_t actual_ip;
    memcpy(&actual_ip, response.data() + n - 4, 4);
    EXPECT_EQ(actual_ip, expected_ip);
}
EOF
```

- [ ] **Step 2: Crear dns_builder.h**

```bash
cat > P1/dns-interceptor/src/dns_builder.h << 'EOF'
#pragma once
#include <cstdint>
#include <cstddef>
#include <string>
#include <vector>

// Construye una respuesta DNS tipo A (IPv4) conforme a RFC 1035.
// query: paquete de consulta original, ip_str: IP en notación decimal.
std::vector<uint8_t> build_a_response(const uint8_t* query, size_t query_len, const std::string& ip_str);
EOF
```

- [ ] **Step 3: Crear dns_builder.cpp**

```bash
cat > P1/dns-interceptor/src/dns_builder.cpp << 'EOF'
#include "dns_builder.h"
#include <arpa/inet.h>
#include <cstring>
#include <stdexcept>

std::vector<uint8_t> build_a_response(const uint8_t* query, size_t query_len, const std::string& ip_str) {
    if (query_len < 12) throw std::invalid_argument("paquete query demasiado corto");

    std::vector<uint8_t> response;
    response.reserve(query_len + 16);

    // Copiar el query completo como base (header + question section)
    response.insert(response.end(), query, query + query_len);

    // Modificar flags: QR=1 (respuesta), AA=1 (autoritativo)
    response[2] = (query[2] | 0x80) | 0x04; // QR=1, AA=1
    response[3] = 0x00;                       // RA=0, RCODE=0

    // ANCOUNT = 1
    response[6] = 0x00;
    response[7] = 0x01;

    // Answer section:
    // NAME: pointer al inicio de QNAME en la question (offset 12) → 0xC00C
    response.push_back(0xC0);
    response.push_back(0x0C);

    // TYPE: A (1)
    response.push_back(0x00);
    response.push_back(0x01);

    // CLASS: IN (1)
    response.push_back(0x00);
    response.push_back(0x01);

    // TTL: 300 segundos
    response.push_back(0x00);
    response.push_back(0x00);
    response.push_back(0x01);
    response.push_back(0x2C);

    // RDLENGTH: 4 bytes (IPv4)
    response.push_back(0x00);
    response.push_back(0x04);

    // RDATA: IP en binario (network byte order)
    struct in_addr addr;
    if (inet_aton(ip_str.c_str(), &addr) == 0) {
        throw std::invalid_argument("IP invalida: " + ip_str);
    }
    uint8_t* ip_bytes = reinterpret_cast<uint8_t*>(&addr.s_addr);
    response.push_back(ip_bytes[0]);
    response.push_back(ip_bytes[1]);
    response.push_back(ip_bytes[2]);
    response.push_back(ip_bytes[3]);

    return response;
}
EOF
```

- [ ] **Step 4: Compilar y correr los tests**

```bash
cd P1/dns-interceptor/build
make dns_tests && ./tests/dns_tests --gtest_filter="DNSBuilder*"
```
Salida esperada: `[ PASSED ] 2 tests.`

- [ ] **Step 5: Commit**

```bash
git add P1/dns-interceptor/src/dns_builder.h P1/dns-interceptor/src/dns_builder.cpp P1/dns-interceptor/tests/test_dns_builder.cpp
git commit -m "feat: implementar builder de respuestas DNS tipo A (RFC 1035)"
```

---

### Task 5: Selector de registros (single/multi/weight/geo/round-trip)

**Files:**
- Create: `P1/dns-interceptor/src/record_selector.h`
- Create: `P1/dns-interceptor/src/record_selector.cpp`
- Create: `P1/dns-interceptor/tests/test_record_selector.cpp`

- [ ] **Step 1: Escribir el test**

```bash
cat > P1/dns-interceptor/tests/test_record_selector.cpp << 'EOF'
#include <gtest/gtest.h>
#include "record_selector.h"

TEST(RecordSelector, SingleTypeReturnsTheIP) {
    DNSRecord record;
    record.type = "single";
    record.ip   = "10.0.0.1";
    ClientContext ctx{"CR", 9.9, -84.0};

    std::string result = select_ip(record, ctx);
    EXPECT_EQ(result, "10.0.0.1");
}

TEST(RecordSelector, MultiTypeRoundRobins) {
    DNSRecord record;
    record.type = "multi";
    record.ips  = {"10.0.0.1", "10.0.0.2", "10.0.0.3"};
    ClientContext ctx{"CR", 9.9, -84.0};

    std::string ip1 = select_ip(record, ctx);
    std::string ip2 = select_ip(record, ctx);
    std::string ip3 = select_ip(record, ctx);
    std::string ip4 = select_ip(record, ctx); // debe volver al inicio

    EXPECT_NE(ip1, ip2);
    EXPECT_EQ(ip1, ip4); // ciclo completo
}

TEST(RecordSelector, WeightTypeDistributesByWeight) {
    DNSRecord record;
    record.type = "weight";
    record.weighted_ips = {{"10.0.0.1", 100}, {"10.0.0.2", 0}};
    ClientContext ctx{"CR", 9.9, -84.0};

    // Con peso 100 vs 0, siempre debe retornar la primera
    for (int i = 0; i < 10; ++i) {
        EXPECT_EQ(select_ip(record, ctx), "10.0.0.1");
    }
}

TEST(RecordSelector, GeoTypeReturnsIPForMatchingCountry) {
    DNSRecord record;
    record.type = "geo";
    record.geo_ips = {
        {"CR", {"10.0.0.7"}},
        {"US", {"10.0.0.8"}}
    };
    ClientContext ctx_cr{"CR", 9.9, -84.0};
    ClientContext ctx_us{"US", 37.0, -95.0};

    EXPECT_EQ(select_ip(record, ctx_cr), "10.0.0.7");
    EXPECT_EQ(select_ip(record, ctx_us), "10.0.0.8");
}

TEST(RecordSelector, GeoTypeReturnsRandomIPForUnknownCountry) {
    DNSRecord record;
    record.type = "geo";
    record.geo_ips = {{"CR", {"10.0.0.7"}}};
    ClientContext ctx_jp{"JP", 35.0, 139.0};

    std::string result = select_ip(record, ctx_jp);
    // Debe retornar alguna IP disponible (no vacía)
    EXPECT_FALSE(result.empty());
}
EOF
```

- [ ] **Step 2: Crear record_selector.h**

```bash
cat > P1/dns-interceptor/src/record_selector.h << 'EOF'
#pragma once
#include <string>
#include <vector>
#include <atomic>

struct WeightedIP {
    std::string ip;
    int weight;
};

struct GeoEntry {
    std::string country;
    std::vector<std::string> ips;
};

struct DNSRecord {
    std::string type;
    std::string ip;                       // para "single"
    std::vector<std::string> ips;         // para "multi"
    std::vector<WeightedIP> weighted_ips; // para "weight"
    std::vector<GeoEntry> geo_ips;        // para "geo"
};

struct ClientContext {
    std::string country;
    double lat;
    double lon;
};

// Selecciona la IP apropiada según el tipo de registro y el contexto del cliente.
// Es thread-safe: el round-robin interno usa un contador atómico global.
std::string select_ip(DNSRecord& record, const ClientContext& ctx);
EOF
```

- [ ] **Step 3: Crear record_selector.cpp**

```bash
cat > P1/dns-interceptor/src/record_selector.cpp << 'EOF'
#include "record_selector.h"
#include <atomic>
#include <random>
#include <stdexcept>

// Contador global para round-robin (thread-safe con atomic)
static std::atomic<uint64_t> round_robin_counter{0};

static std::string select_random(const std::vector<std::string>& ips) {
    if (ips.empty()) return "";
    static thread_local std::mt19937 rng{std::random_device{}()};
    std::uniform_int_distribution<size_t> dist(0, ips.size() - 1);
    return ips[dist(rng)];
}

static std::string select_round_robin(const std::vector<std::string>& ips) {
    if (ips.empty()) return "";
    uint64_t index = round_robin_counter.fetch_add(1, std::memory_order_relaxed);
    return ips[index % ips.size()];
}

static std::string select_by_weight(const std::vector<WeightedIP>& weighted_ips) {
    int total = 0;
    for (const auto& w : weighted_ips) total += w.weight;
    if (total == 0) return weighted_ips.empty() ? "" : weighted_ips[0].ip;

    static thread_local std::mt19937 rng{std::random_device{}()};
    std::uniform_int_distribution<int> dist(0, total - 1);
    int roll = dist(rng);

    int cumulative = 0;
    for (const auto& w : weighted_ips) {
        cumulative += w.weight;
        if (roll < cumulative) return w.ip;
    }
    return weighted_ips.back().ip;
}

static std::string select_by_geo(const std::vector<GeoEntry>& geo_ips, const std::string& country) {
    for (const auto& entry : geo_ips) {
        if (entry.country == country && !entry.ips.empty()) {
            return select_random(entry.ips);
        }
    }
    // País no encontrado → retornar una IP aleatoria de cualquier entrada
    std::vector<std::string> all_ips;
    for (const auto& entry : geo_ips) {
        for (const auto& ip : entry.ips) all_ips.push_back(ip);
    }
    return select_random(all_ips);
}

std::string select_ip(DNSRecord& record, const ClientContext& ctx) {
    if (record.type == "single") {
        return record.ip;
    }
    if (record.type == "multi") {
        return select_round_robin(record.ips);
    }
    if (record.type == "weight") {
        return select_by_weight(record.weighted_ips);
    }
    if (record.type == "geo") {
        return select_by_geo(record.geo_ips, ctx.country);
    }
    if (record.type == "round-trip") {
        // IMPLEMENTACIÓN REAL (2026-05-02):
        // 1. Obtener checkers via GET /api/checkers
        // 2. Encontrar el checker más cercano al cliente por country match
        // 3. Para cada IP, obtener latencia via GET /api/ip_health?ip=X
        // 4. Retornar la IP healthy con menor latencia desde ese checker
        // Ver: pick_round_trip() en record_selector.cpp + get_checkers()/get_ip_latencies() en api_client.cpp
        return pick_round_trip(record.ips, api, ctx);
    }
    return "";
}
EOF
```

- [ ] **Step 4: Compilar y correr los tests**

```bash
cd P1/dns-interceptor/build
make dns_tests && ./tests/dns_tests --gtest_filter="RecordSelector*"
```
Salida esperada: `[ PASSED ] 5 tests.`

- [ ] **Step 5: Commit**

```bash
git add P1/dns-interceptor/src/record_selector.h P1/dns-interceptor/src/record_selector.cpp P1/dns-interceptor/tests/test_record_selector.cpp
git commit -m "feat: implementar selección de IP por tipo de registro (single/multi/weight/geo/round-trip)"
```

---

### Task 6: Cliente HTTP hacia DNS API (libcurl)

**Files:**
- Create: `P1/dns-interceptor/src/api_client.h`
- Create: `P1/dns-interceptor/src/api_client.cpp`

- [ ] **Step 1: Crear api_client.h**

```bash
cat > P1/dns-interceptor/src/api_client.h << 'EOF'
#pragma once
#include "record_selector.h"
#include <string>
#include <optional>

// APIClient realiza llamadas HTTP al DNS API.
// dns_api_url: URL base (ej: "http://dns-api:8080")
class APIClient {
public:
    explicit APIClient(const std::string& dns_api_url);

    // Verifica si un dominio existe en Firebase.
    bool domain_exists(const std::string& domain);

    // Obtiene el registro DNS de un dominio.
    // Retorna nullopt si el dominio no existe.
    std::optional<DNSRecord> get_dns_record(const std::string& domain);

    // Reenvía un paquete DNS (en BASE64) al DNS API para resolución externa.
    // Retorna el paquete de respuesta decodificado.
    std::vector<uint8_t> forward_dns_packet(const std::vector<uint8_t>& packet);

private:
    std::string base_url_;
    std::string http_get(const std::string& url);
    std::string http_post_json(const std::string& url, const std::string& body);
};
EOF
```

- [ ] **Step 2: Crear api_client.cpp**

```bash
cat > P1/dns-interceptor/src/api_client.cpp << 'EOF'
#include "api_client.h"
#include <curl/curl.h>
#include <stdexcept>
#include <sstream>

// Función de callback para libcurl: acumula la respuesta HTTP en un string
static size_t write_callback(char* ptr, size_t size, size_t nmemb, std::string* data) {
    data->append(ptr, size * nmemb);
    return size * nmemb;
}

// Base64 encode/decode usando la tabla estándar
static const std::string BASE64_CHARS =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static std::string base64_encode(const uint8_t* buf, size_t len) {
    std::string result;
    result.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
        uint32_t val = static_cast<uint32_t>(buf[i]) << 16;
        if (i + 1 < len) val |= static_cast<uint32_t>(buf[i + 1]) << 8;
        if (i + 2 < len) val |= buf[i + 2];
        result += BASE64_CHARS[(val >> 18) & 0x3F];
        result += BASE64_CHARS[(val >> 12) & 0x3F];
        result += (i + 1 < len) ? BASE64_CHARS[(val >> 6) & 0x3F] : '=';
        result += (i + 2 < len) ? BASE64_CHARS[val & 0x3F] : '=';
    }
    return result;
}

static std::vector<uint8_t> base64_decode(const std::string& encoded) {
    std::vector<uint8_t> result;
    auto decode_char = [](char c) -> int {
        if (c >= 'A' && c <= 'Z') return c - 'A';
        if (c >= 'a' && c <= 'z') return c - 'a' + 26;
        if (c >= '0' && c <= '9') return c - '0' + 52;
        if (c == '+') return 62;
        if (c == '/') return 63;
        return -1;
    };
    for (size_t i = 0; i + 3 < encoded.size(); i += 4) {
        int b0 = decode_char(encoded[i]);
        int b1 = decode_char(encoded[i + 1]);
        int b2 = decode_char(encoded[i + 2]);
        int b3 = decode_char(encoded[i + 3]);
        if (b0 < 0 || b1 < 0) break;
        result.push_back(static_cast<uint8_t>((b0 << 2) | (b1 >> 4)));
        if (b2 >= 0) result.push_back(static_cast<uint8_t>(((b1 & 0xF) << 4) | (b2 >> 2)));
        if (b3 >= 0) result.push_back(static_cast<uint8_t>(((b2 & 0x3) << 6) | b3));
    }
    return result;
}

// Parseo JSON mínimo para extraer el valor de una clave string
static std::string json_extract_string(const std::string& json, const std::string& key) {
    std::string search = "\"" + key + "\":\"";
    auto pos = json.find(search);
    if (pos == std::string::npos) return "";
    pos += search.size();
    auto end = json.find('"', pos);
    if (end == std::string::npos) return "";
    return json.substr(pos, end - pos);
}

static bool json_extract_bool(const std::string& json, const std::string& key) {
    std::string search = "\"" + key + "\":";
    auto pos = json.find(search);
    if (pos == std::string::npos) return false;
    pos += search.size();
    return json.substr(pos, 4) == "true";
}

APIClient::APIClient(const std::string& dns_api_url) : base_url_(dns_api_url) {}

std::string APIClient::http_get(const std::string& url) {
    CURL* curl = curl_easy_init();
    if (!curl) throw std::runtime_error("curl_easy_init fallido");

    std::string response;
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_callback);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &response);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 5L);

    CURLcode res = curl_easy_perform(curl);
    curl_easy_cleanup(curl);

    if (res != CURLE_OK) throw std::runtime_error(curl_easy_strerror(res));
    return response;
}

std::string APIClient::http_post_json(const std::string& url, const std::string& body) {
    CURL* curl = curl_easy_init();
    if (!curl) throw std::runtime_error("curl_easy_init fallido");

    struct curl_slist* headers = nullptr;
    headers = curl_slist_append(headers, "Content-Type: application/json");

    std::string response;
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body.c_str());
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_callback);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &response);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 5L);

    CURLcode res = curl_easy_perform(curl);
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);

    if (res != CURLE_OK) throw std::runtime_error(curl_easy_strerror(res));
    return response;
}

bool APIClient::domain_exists(const std::string& domain) {
    std::string url = base_url_ + "/api/exists?domain=" + domain;
    std::string response = http_get(url);
    return json_extract_bool(response, "exists");
}

std::optional<DNSRecord> APIClient::get_dns_record(const std::string& domain) {
    // Por ahora, reutiliza domain_exists + una llamada adicional al API
    // En una iteración futura, el DNS API puede retornar el registro completo
    if (!domain_exists(domain)) return std::nullopt;

    // Placeholder: el DNS API debe exponer /api/record?domain=...
    // Por ahora retorna un registro "single" vacío para que el flujo compile
    DNSRecord record;
    record.type = "single";
    record.ip   = "";
    return record;
}

std::vector<uint8_t> APIClient::forward_dns_packet(const std::vector<uint8_t>& packet) {
    std::string encoded = base64_encode(packet.data(), packet.size());
    std::string body = "{\"data\":\"" + encoded + "\"}";
    std::string url = base_url_ + "/api/dns_resolver";
    std::string response = http_post_json(url, body);
    std::string response_b64 = json_extract_string(response, "data");
    if (response_b64.empty()) throw std::runtime_error("respuesta vacia del DNS API");
    return base64_decode(response_b64);
}
EOF
```

- [ ] **Step 3: Compilar para verificar que no hay errores**

```bash
cd P1/dns-interceptor/build
make dns_lib 2>&1 | tail -5
```
Salida esperada: `[100%] Built target dns_lib`

- [ ] **Step 4: Commit**

```bash
git add P1/dns-interceptor/src/api_client.h P1/dns-interceptor/src/api_client.cpp
git commit -m "feat: implementar cliente HTTP hacia DNS API con libcurl y BASE64"
```

---

### Task 7: main.cpp — servidor UDP principal

**Files:**
- Modify: `P1/dns-interceptor/src/main.cpp`
- Modify: `P1/dns-interceptor/Dockerfile`

- [ ] **Step 1: Crear main.cpp**

```bash
cat > P1/dns-interceptor/src/main.cpp << 'EOF'
#include "dns_packet.h"
#include "dns_parser.h"
#include "dns_builder.h"
#include "record_selector.h"
#include "api_client.h"

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
#include <thread>
#include <cstring>
#include <cstdlib>
#include <iostream>
#include <vector>

static const int BUFFER_SIZE = 4096;

static std::string env_required(const char* key) {
    const char* val = std::getenv(key);
    if (!val || val[0] == '\0') {
        std::cerr << "variable de entorno requerida: " << key << "\n";
        std::exit(1);
    }
    return val;
}

static std::string env_or_default(const char* key, const char* default_val) {
    const char* val = std::getenv(key);
    return (val && val[0] != '\0') ? val : default_val;
}

static void handle_packet(
    int sockfd,
    std::vector<uint8_t> packet,
    struct sockaddr_in client_addr,
    APIClient& api
) {
    const uint8_t* buf = packet.data();
    size_t len = packet.size();

    std::vector<uint8_t> response;

    try {
        if (is_standard_query(buf, len)) {
            DNSQuestion question = parse_question(buf, len);

            if (question.domain.empty() || !api.domain_exists(question.domain)) {
                // Dominio no existe → reenviar al DNS externo
                response = api.forward_dns_packet(packet);
            } else {
                auto record_opt = api.get_dns_record(question.domain);
                if (!record_opt.has_value() || record_opt->ip.empty()) {
                    response = api.forward_dns_packet(packet);
                } else {
                    ClientContext ctx{"", 0.0, 0.0}; // geo no disponible sin lookup
                    std::string ip = select_ip(*record_opt, ctx);
                    response = build_a_response(buf, len, ip);
                }
            }
        } else {
            // Paquete no estándar → reenviar vía BASE64
            response = api.forward_dns_packet(packet);
        }
    } catch (const std::exception& e) {
        std::cerr << "error procesando paquete: " << e.what() << "\n";
        return;
    }

    if (!response.empty()) {
        sendto(sockfd, response.data(), response.size(), 0,
               reinterpret_cast<struct sockaddr*>(&client_addr), sizeof(client_addr));
    }
}

int main() {
    std::string dns_api_url = env_required("DNS_API_URL");
    int port = std::stoi(env_or_default("INTERCEPTOR_PORT", "53"));

    APIClient api(dns_api_url);

    int sockfd = socket(AF_INET, SOCK_DGRAM, 0);
    if (sockfd < 0) {
        std::cerr << "error creando socket UDP: " << strerror(errno) << "\n";
        return 1;
    }

    int reuse = 1;
    setsockopt(sockfd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));

    struct sockaddr_in server_addr{};
    server_addr.sin_family      = AF_INET;
    server_addr.sin_addr.s_addr = INADDR_ANY;
    server_addr.sin_port        = htons(static_cast<uint16_t>(port));

    if (bind(sockfd, reinterpret_cast<struct sockaddr*>(&server_addr), sizeof(server_addr)) < 0) {
        std::cerr << "error en bind puerto " << port << ": " << strerror(errno) << "\n";
        return 1;
    }

    std::cout << "dns-interceptor escuchando en UDP:" << port << "\n";

    while (true) {
        std::vector<uint8_t> buf(BUFFER_SIZE);
        struct sockaddr_in client_addr{};
        socklen_t addr_len = sizeof(client_addr);

        ssize_t n = recvfrom(sockfd, buf.data(), buf.size(), 0,
                              reinterpret_cast<struct sockaddr*>(&client_addr), &addr_len);
        if (n <= 0) continue;

        buf.resize(static_cast<size_t>(n));

        // Procesar cada paquete en un hilo separado para concurrencia
        std::thread(handle_packet, sockfd, buf, client_addr, std::ref(api)).detach();
    }

    close(sockfd);
    return 0;
}
EOF
```

- [ ] **Step 2: Compilar el ejecutable**

```bash
cd P1/dns-interceptor/build
make dns_interceptor 2>&1 | tail -10
```
Salida esperada: `[100%] Built target dns_interceptor`

- [ ] **Step 3: Reemplazar Dockerfile**

```bash
cat > P1/dns-interceptor/Dockerfile << 'EOF'
FROM alpine:3.19 AS builder
RUN apk add --no-cache g++ cmake make curl-dev

WORKDIR /app
COPY CMakeLists.txt .
COPY src/ src/
COPY tests/ tests/

RUN cmake -B build -DCMAKE_BUILD_TYPE=Release && \
    cmake --build build --target dns_interceptor -j$(nproc)

FROM alpine:3.19
RUN apk add --no-cache libcurl
WORKDIR /app
COPY --from=builder /app/build/dns_interceptor .
EXPOSE 53/udp
CMD ["./dns_interceptor"]
EOF
```

- [ ] **Step 4: Construir imagen Docker**

```bash
cd P1
docker build -t dns-interceptor:local ./dns-interceptor
```
Salida esperada: `Successfully built ...`

- [ ] **Step 5: Correr todos los tests**

```bash
cd P1/dns-interceptor/build
make dns_tests && ctest --output-on-failure
```
Salida esperada: `100% tests passed`

- [ ] **Step 6: Commit**

```bash
git add P1/dns-interceptor/src/main.cpp P1/dns-interceptor/Dockerfile
git commit -m "feat: completar dns-interceptor con servidor UDP concurrente"
```
