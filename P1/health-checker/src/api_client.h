#pragma once
#include "tcp_checker.h"
#include <stdbool.h>

#define MAX_IPS           64
#define MAX_IP_LEN        48
#define MAX_DOMAIN_LEN    256
#define MAX_PATH_LEN      256
#define MAX_AUTH_LEN      128
#define MAX_CODES         8
#define MAX_TARGETS       256

typedef struct {
    char domain[MAX_DOMAIN_LEN];
    char ips[MAX_IPS][MAX_IP_LEN];
    int  ip_count;
    char check_type[8];                 /* "tcp" o "http" */
    int  port;                          /* para TCP: puerto a conectar */
    char path[MAX_PATH_LEN];            /* para HTTP: path a solicitar */
    int  expected_codes[MAX_CODES];
    int  n_expected_codes;
    int  timeout_ms;
    int  retries;
    char basic_auth[MAX_AUTH_LEN];      /* "usuario:contrasena" o vacio */
    char host[MAX_DOMAIN_LEN];          /* Host header HTTP, ej: "google.com" */
} HealthTarget;

typedef struct {
    HealthTarget targets[MAX_TARGETS];
    int count;
} TargetList;

/* Lee todos los registros de dns_records via GET /api/records y extrae targets.
   api_url: URL base del DNS API (ej: "http://dns-api:8080").
   Retorna 0 en exito, -1 en error. */
int api_get_targets(const char* api_url, TargetList* out);

/* Reporta resultado de un health check via POST /api/ip_health.
   Retorna 0 en exito, -1 en error. */
int api_post_ip_health(const char* api_url, const char* ip,
                       const char* checker_id, bool healthy, long latency_ms);

/* Registra este checker via POST /api/checkers.
   Retorna 0 en exito, -1 en error. */
int api_register_checker(const char* api_url, const char* checker_id,
                         double lat, double lon,
                         const char* country, const char* city);
