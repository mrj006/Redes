#include "api_client.h"
#include <curl/curl.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

/* ── Buffer acumulador ────────────────────────────────────────────────────── */

typedef struct { char* data; size_t size; } Buffer;

static size_t accumulate(void* ptr, size_t size, size_t nmemb, void* userdata) {
    Buffer* buf = (Buffer*)userdata;
    size_t add = size * nmemb;
    buf->data = realloc(buf->data, buf->size + add + 1);
    memcpy(buf->data + buf->size, ptr, add);
    buf->size += add;
    buf->data[buf->size] = '\0';
    return add;
}

static void buffer_init(Buffer* b) { b->data = malloc(1); b->data[0] = '\0'; b->size = 0; }
static void buffer_free(Buffer* b) { free(b->data); b->data = NULL; b->size = 0; }

/* ── HTTP helpers ─────────────────────────────────────────────────────────── */

static int http_get(const char* url, Buffer* out) {
    CURL* curl = curl_easy_init();
    if (!curl) return -1;
    buffer_init(out);
    curl_easy_setopt(curl, CURLOPT_URL, url);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, accumulate);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, out);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 10L);
    CURLcode res = curl_easy_perform(curl);
    curl_easy_cleanup(curl);
    return (res == CURLE_OK) ? 0 : -1;
}

static int http_post_json(const char* url, const char* body) {
    CURL* curl = curl_easy_init();
    if (!curl) return -1;
    struct curl_slist* headers = NULL;
    headers = curl_slist_append(headers, "Content-Type: application/json");
    Buffer discard;
    buffer_init(&discard);
    curl_easy_setopt(curl, CURLOPT_URL, url);
    curl_easy_setopt(curl, CURLOPT_POST, 1L);
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body);
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, accumulate);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &discard);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 10L);
    CURLcode res = curl_easy_perform(curl);
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    buffer_free(&discard);
    return (res == CURLE_OK) ? 0 : -1;
}

/* ── Helpers de parseo JSON minimalista ──────────────────────────────────── */

/* Extrae el valor de una clave string simple: "key":"value" */
static int json_str(const char* json, const char* key, char* out, size_t out_len) {
    char search[256];
    snprintf(search, sizeof(search), "\"%s\":\"", key);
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

/* Extrae el valor de una clave int simple: "key":N */
static int json_int(const char* json, const char* key, int def) {
    char search[256];
    snprintf(search, sizeof(search), "\"%s\":", key);
    const char* pos = strstr(json, search);
    if (!pos) return def;
    pos += strlen(search);
    return atoi(pos);
}

/* Recorre el array "ips":[...] y extrae hasta MAX_IPS strings */
static int json_str_array(const char* json, const char* key,
                          char out[][MAX_IP_LEN], int max_count) {
    char search[256];
    snprintf(search, sizeof(search), "\"%s\":[", key);
    const char* pos = strstr(json, search);
    if (!pos) return 0;
    pos += strlen(search);
    const char* end = strchr(pos, ']');
    if (!end) return 0;

    int count = 0;
    const char* cur = pos;
    while (count < max_count && cur < end) {
        cur = strchr(cur, '"');
        if (!cur || cur >= end) break;
        cur++;
        const char* close = strchr(cur, '"');
        if (!close || close >= end) break;
        size_t len = (size_t)(close - cur);
        if (len >= MAX_IP_LEN) len = MAX_IP_LEN - 1;
        strncpy(out[count], cur, len);
        out[count][len] = '\0';
        count++;
        cur = close + 1;
    }
    return count;
}

/* Extrae un array de ints de "expected_codes":[200,204] */
static int json_int_array(const char* json, const char* key,
                          int* out, int max_count) {
    char search[256];
    snprintf(search, sizeof(search), "\"%s\":[", key);
    const char* pos = strstr(json, search);
    if (!pos) return 0;
    pos += strlen(search);
    const char* end = strchr(pos, ']');
    if (!end) return 0;

    int count = 0;
    const char* cur = pos;
    while (count < max_count && cur < end) {
        while (cur < end && (*cur < '0' || *cur > '9')) cur++;
        if (cur >= end) break;
        out[count++] = atoi(cur);
        while (cur < end && *cur >= '0' && *cur <= '9') cur++;
    }
    return count;
}

/* ── Parseo de registros DNS del API ──────────────────────────────────────── */

/*
 * El API retorna JSON de la forma:
 * {"records":{"domain.local":{"type":"single","ip":"1.2.3.4",
 *   "health_check":{"type":"tcp","timeout":5,"retries":3,"interval":30}},...}}
 *
 * Para cada registro extraemos las IPs y la config de health_check.
 * Un mismo registro puede tener "ip" (single), "ips" (multi/round-trip),
 * "weighted_ips" (weight), o "geo_ips" (geo).
 */
static void parse_record(const char* record_json, HealthTarget* t) {
    /* IPs según tipo */
    char type_buf[32] = {0};
    json_str(record_json, "type", type_buf, sizeof(type_buf));

    t->ip_count = 0;

    if (strcmp(type_buf, "single") == 0) {
        char ip[MAX_IP_LEN] = {0};
        if (json_str(record_json, "ip", ip, sizeof(ip)) == 0 && ip[0]) {
            strncpy(t->ips[0], ip, MAX_IP_LEN - 1);
            t->ip_count = 1;
        }
    } else if (strcmp(type_buf, "multi") == 0 ||
               strcmp(type_buf, "round-trip") == 0) {
        t->ip_count = json_str_array(record_json, "ips", t->ips, MAX_IPS);
    } else if (strcmp(type_buf, "weight") == 0) {
        /* weighted_ips: extraer solo las IPs del array de objetos, saltar vacías */
        const char* wpos = strstr(record_json, "\"weighted_ips\":[");
        int count = 0;
        if (wpos) {
            wpos += strlen("\"weighted_ips\":[");
            const char* wend = strstr(wpos, "\"health_check\"");
            if (!wend) wend = record_json + strlen(record_json);
            while (count < MAX_IPS && wpos < wend) {
                wpos = strstr(wpos, "\"ip\":\"");
                if (!wpos || wpos >= wend) break;
                wpos += 6;
                const char* end = strchr(wpos, '"');
                if (!end || end >= wend) break;
                size_t len = (size_t)(end - wpos);
                if (len > 0 && len < MAX_IP_LEN) {
                    strncpy(t->ips[count], wpos, len);
                    t->ips[count][len] = '\0';
                    count++;
                }
                wpos = end + 1;
            }
        }
        t->ip_count = count;
    } else if (strcmp(type_buf, "geo") == 0) {
        /* geo_ips: extraer todas las IPs de todos los países */
        const char* gpos = record_json;
        const char* geo_end = strstr(record_json, "\"health_check\"");
        if (!geo_end) geo_end = record_json + strlen(record_json);
        int count = 0;
        while (count < MAX_IPS && gpos < geo_end) {
            gpos = strstr(gpos, "\"ips\":[");
            if (!gpos || gpos >= geo_end) break;
            gpos += 7;
            const char* arr_end = strchr(gpos, ']');
            if (!arr_end || arr_end >= geo_end) break;
            const char* cur = gpos;
            while (count < MAX_IPS && cur < arr_end) {
                cur = strchr(cur, '"');
                if (!cur || cur >= arr_end) break;
                cur++;
                const char* close = strchr(cur, '"');
                if (!close || close >= arr_end) break;
                size_t len = (size_t)(close - cur);
                if (len >= MAX_IP_LEN) len = MAX_IP_LEN - 1;
                strncpy(t->ips[count], cur, len);
                t->ips[count][len] = '\0';
                count++;
                cur = close + 1;
            }
            gpos = arr_end + 1;
        }
        t->ip_count = count;
    }

    /* health_check config */
    t->timeout_ms = 3000;
    t->retries    = 3;
    t->port       = 80;
    strncpy(t->path, "/", 2);
    t->expected_codes[0] = 200;
    t->n_expected_codes  = 1;
    t->basic_auth[0]     = '\0';
    t->host[0]           = '\0';
    strncpy(t->check_type, "tcp", 4);

    const char* hc = strstr(record_json, "\"health_check\":{");
    if (!hc) hc = strstr(record_json, "\"health_check\": {");
    if (hc) {
        hc += strlen("\"health_check\":{");
        /* Puede tener espacio tras {, ajustar */
        while (*hc == ' ') hc++;

        char hc_type[16] = {0};
        json_str(hc, "type", hc_type, sizeof(hc_type));
        if (hc_type[0]) strncpy(t->check_type, hc_type, sizeof(t->check_type) - 1);

        int to = json_int(hc, "timeout", 3);
        t->timeout_ms = to * 1000;

        int retries = json_int(hc, "retries", 3);
        t->retries = retries;

        int port = json_int(hc, "port", 0);
        if (port > 0) t->port = port;

        char path[MAX_PATH_LEN] = {0};
        if (json_str(hc, "path", path, sizeof(path)) == 0 && path[0])
            strncpy(t->path, path, MAX_PATH_LEN - 1);

        int nc = json_int_array(hc, "expected_codes", t->expected_codes, MAX_CODES);
        if (nc > 0) t->n_expected_codes = nc;

        char username[64] = {0}, password[64] = {0};
        if (json_str(hc, "username", username, sizeof(username)) == 0 &&
            json_str(hc, "password", password, sizeof(password)) == 0 &&
            username[0]) {
            snprintf(t->basic_auth, MAX_AUTH_LEN, "%s:%s", username, password);
        }

        char host[MAX_DOMAIN_LEN] = {0};
        if (json_str(hc, "host", host, sizeof(host)) == 0 && host[0])
            strncpy(t->host, host, MAX_DOMAIN_LEN - 1);
    }
}

/* ── API pública ──────────────────────────────────────────────────────────── */

int api_get_targets(const char* api_url, TargetList* out) {
    char url[512];
    snprintf(url, sizeof(url), "%s/api/records", api_url);

    Buffer resp;
    if (http_get(url, &resp) != 0) { buffer_free(&resp); return -1; }

    out->count = 0;

    /* El JSON tiene la forma: {"records":{"domain":{ record },...}} */
    const char* pos = resp.data;
    const char* records_start = strstr(pos, "\"records\":{");
    if (!records_start) { buffer_free(&resp); return 0; }
    records_start += strlen("\"records\":{");

    /* Iterar sobre claves del objeto records */
    while (out->count < MAX_TARGETS) {
        /* Buscar la clave (dominio) */
        const char* key_start = strchr(records_start, '"');
        if (!key_start) break;
        key_start++;
        const char* key_end = strchr(key_start, '"');
        if (!key_end) break;

        HealthTarget* t = &out->targets[out->count];
        memset(t, 0, sizeof(*t));

        size_t domain_len = (size_t)(key_end - key_start);
        if (domain_len >= MAX_DOMAIN_LEN) domain_len = MAX_DOMAIN_LEN - 1;
        strncpy(t->domain, key_start, domain_len);
        t->domain[domain_len] = '\0';

        /* Buscar el objeto de valor { ... } */
        const char* val_start = strchr(key_end + 1, '{');
        if (!val_start) break;

        /* Encontrar el cierre de este objeto contando llaves */
        int depth = 0;
        const char* cur = val_start;
        while (*cur) {
            if (*cur == '{') depth++;
            else if (*cur == '}') { depth--; if (depth == 0) break; }
            cur++;
        }
        if (depth != 0) break;

        /* Copiar el objeto de registro para parsearlo */
        size_t rec_len = (size_t)(cur - val_start + 1);
        char* rec_buf = malloc(rec_len + 1);
        if (!rec_buf) break;
        strncpy(rec_buf, val_start, rec_len);
        rec_buf[rec_len] = '\0';

        parse_record(rec_buf, t);
        free(rec_buf);

        if (t->ip_count > 0) out->count++;

        records_start = cur + 1;
        /* Salir si llegamos al cierre del objeto records */
        if (*records_start == '}') break;
    }

    buffer_free(&resp);
    return 0;
}

int api_post_ip_health(const char* api_url, const char* ip,
                       const char* checker_id, bool healthy, long latency_ms) {
    char url[512];
    snprintf(url, sizeof(url), "%s/api/ip_health", api_url);

    char body[512];
    snprintf(body, sizeof(body),
        "{\"ip\":\"%s\",\"checker_id\":\"%s\","
        "\"healthy\":%s,\"latency_ms\":%ld}",
        ip, checker_id,
        healthy ? "true" : "false",
        latency_ms >= 0 ? latency_ms : 0);

    return http_post_json(url, body);
}

int api_register_checker(const char* api_url, const char* checker_id,
                         double lat, double lon,
                         const char* country, const char* city) {
    char url[512];
    snprintf(url, sizeof(url), "%s/api/checkers", api_url);

    char body[512];
    snprintf(body, sizeof(body),
        "{\"checker_id\":\"%s\",\"lat\":%.6f,\"lon\":%.6f,"
        "\"country\":\"%s\",\"city\":\"%s\"}",
        checker_id, lat, lon, country, city);

    return http_post_json(url, body);
}
