#pragma once
#include "tcp_checker.h"

/* Realiza un HTTP GET a base_url/path.
   Si basic_auth no es NULL debe tener formato "usuario:contrasena".
   expected_codes: array de codigos HTTP aceptados (n_codes elementos).
   Retorna CheckResult con reachable=true si el codigo HTTP esta en expected_codes. */
CheckResult http_check(const char* base_url, const char* path,
                       int timeout_ms,
                       const int* expected_codes, int n_codes,
                       const char* basic_auth,
                       const char* host);
