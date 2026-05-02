#pragma once
#include <stdbool.h>

typedef struct {
    bool reachable;
    long latency_ms;
} CheckResult;

/* Intenta conectar via TCP a host:port con timeout_ms milisegundos.
   Retorna CheckResult con el estado y latencia medida. */
CheckResult tcp_check(const char* host, int port, int timeout_ms);
