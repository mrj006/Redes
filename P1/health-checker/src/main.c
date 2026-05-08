#include "api_client.h"
#include "tcp_checker.h"
#include "http_checker.h"
#include <curl/curl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

static const char* required_env(const char* key) {
    const char* val = getenv(key);
    if (!val || val[0] == '\0') {
        fprintf(stderr, "variable de entorno requerida: %s\n", key);
        exit(1);
    }
    return val;
}

static const char* env_or(const char* key, const char* def) {
    const char* val = getenv(key);
    return (val && val[0] != '\0') ? val : def;
}

int main(void) {
    curl_global_init(CURL_GLOBAL_DEFAULT);

    const char* api_url    = required_env("DNS_API_URL");
    const char* checker_id = required_env("CHECKER_ID");
    const char* country    = required_env("CHECKER_COUNTRY");
    const char* city       = required_env("CHECKER_CITY");
    double lat = atof(env_or("CHECKER_LAT", "0.0"));
    double lon = atof(env_or("CHECKER_LON", "0.0"));
    int interval = atoi(env_or("HEALTH_CHECK_INTERVAL", "60"));

    int lat_min = atoi(env_or("LATENCY_MIN_MS", "10"));
    int lat_max = atoi(env_or("LATENCY_MAX_MS", "500"));
    if (lat_max <= lat_min) lat_max = lat_min + 490;

    unsigned seed = (unsigned)time(NULL);
    for (const char* p = checker_id; *p; p++) seed = seed * 31 + (unsigned char)*p;
    srand(seed);

    printf("health-checker iniciado\n");
    printf("  checker_id=%s country=%s city=%s lat=%.4f lon=%.4f intervalo=%ds\n",
           checker_id, country, city, lat, lon, interval);
    printf("  latencia simulada: uniforme [%d, %d] ms\n", lat_min, lat_max);

    /* Registrar este checker en el DNS API */
    if (api_register_checker(api_url, checker_id, lat, lon, country, city) != 0) {
        fprintf(stderr, "advertencia: no se pudo registrar el checker (continuando)\n");
    } else {
        printf("checker registrado correctamente\n");
    }

    while (1) {
        printf("[ciclo] iniciando verificacion de targets...\n");
        TargetList targets;
        memset(&targets, 0, sizeof(targets));

        if (api_get_targets(api_url, &targets) != 0) {
            fprintf(stderr, "error leyendo targets del DNS API, reintentando en %ds\n", interval);
            sleep(interval);
            continue;
        }

        printf("verificando %d targets...\n", targets.count);

        for (int i = 0; i < targets.count; i++) {
            HealthTarget* t = &targets.targets[i];

            for (int j = 0; j < t->ip_count; j++) {
                const char* ip = t->ips[j];
                CheckResult best = {false, -1};

                /* Intentar hasta t->retries veces; quedarse con la primera exitosa */
                for (int attempt = 0; attempt < t->retries; attempt++) {
                    CheckResult r;
                    if (strcmp(t->check_type, "http") == 0) {
                        char base_url[512];
                        snprintf(base_url, sizeof(base_url), "http://%s", ip);
                        r = http_check(base_url, t->path, t->timeout_ms,
                                       t->expected_codes, t->n_expected_codes,
                                       t->basic_auth[0] ? t->basic_auth : NULL,
                                       t->host[0] ? t->host : NULL);
                    } else {
                        /* TCP: usar puerto explícito o 80 por defecto */
                        r = tcp_check(ip, t->port > 0 ? t->port : 80, t->timeout_ms);
                    }

                    if (r.reachable) { best = r; break; }
                }

                if (best.reachable)
                    best.latency_ms = lat_min + rand() % (lat_max - lat_min + 1);

                printf("  [%s] %s (%s): %s latencia=%ldms\n",
                       t->check_type,
                       ip, t->domain,
                       best.reachable ? "healthy" : "unhealthy",
                       best.latency_ms);

                if (api_post_ip_health(api_url, ip, checker_id,
                                       best.reachable, best.latency_ms) != 0) {
                    fprintf(stderr, "  advertencia: no se pudo reportar estado de %s\n", ip);
                }
            }
        }

        sleep(interval);
    }

    curl_global_cleanup();
    return 0;
}
