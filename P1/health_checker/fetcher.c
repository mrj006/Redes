#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <curl/curl.h>
#include "cJSON.h"
#include "check_def.h"
#include "fetcher.h"

typedef struct { char *data; size_t size; } buf_t;

static size_t write_cb(void *contents, size_t size, size_t nmemb, void *userp)
{
    size_t total = size * nmemb;
    buf_t *buf = (buf_t *)userp;
    char  *ptr = realloc(buf->data, buf->size + total + 1);
    
    if (!ptr) return 0; // signal error to curl
    
    buf->data = ptr;
    memcpy(buf->data + buf->size, contents, total);
    buf->size += total;
    buf->data[buf->size] = '\0';
    
    return total;
}


// TCP
static int parse_tcp_fields(const cJSON *item, int index, check_def_t *d)
{
    /* name (required) */
    const cJSON *name = cJSON_GetObjectItemCaseSensitive(item, "name");
    if (!cJSON_IsString(name) || name->valuestring[0] == '\0') {
        fprintf(stderr, "fetcher: check #%d has missing/empty 'name' - skipped\n", index);
        return 1;
    }
    snprintf(d->name, MAX_NAME_LEN, "%s", name->valuestring);

    /* ip (required) */
    const cJSON *ip = cJSON_GetObjectItemCaseSensitive(item, "ip");
    if (!cJSON_IsString(ip) || ip->valuestring[0] == '\0') {
        fprintf(stderr, "fetcher: check '%s' missing 'ip' - skipped\n", d->name);
        return 1;
    }
    snprintf(d->ip, MAX_IP_LEN, "%s", ip->valuestring);

    /* port (required, 1-65535) */
    const cJSON *port = cJSON_GetObjectItemCaseSensitive(item, "port");
    if (!cJSON_IsNumber(port)) {
        fprintf(stderr, "fetcher: check '%s' missing 'port' - skipped\n", d->name);
        return 1;
    }
    d->port = (int)port->valuedouble;
    if (d->port < 1 || d->port > 65535) {
        fprintf(stderr, "fetcher: check '%s' invalid port %d - skipped\n", d->name, d->port);
        return 1;
    }

    /* timeout (optional, ms) */
    const cJSON *timeout = cJSON_GetObjectItemCaseSensitive(item, "timeout");
    d->timeout = DEFAULT_TIMEOUT;
    if (cJSON_IsNumber(timeout)) {
        int t = (int)timeout->valuedouble;
        d->timeout = (t <= 0) ? DEFAULT_TIMEOUT : ((unsigned int)t > MAX_TIMEOUT) ? MAX_TIMEOUT : (unsigned int)t;
    }

    /* retries (optional) */
    const cJSON *retries = cJSON_GetObjectItemCaseSensitive(item, "retries");
    d->retries = 0;
    if (cJSON_IsNumber(retries)) {
        int r = (int)retries->valuedouble;
        d->retries = (r < 0) ? 0 : ((unsigned int)r > MAX_RETRIES) ? MAX_RETRIES : (unsigned int)r;
    }

    /* interval (optional, ms) */
    const cJSON *interval = cJSON_GetObjectItemCaseSensitive(item, "interval");
    d->interval = 0;
    if (cJSON_IsNumber(interval)) {
        int iv = (int)interval->valuedouble;
        d->interval = (iv < 0) ? 0 : ((unsigned int)iv > MAX_INTERVAL) ? MAX_INTERVAL : (unsigned int)iv;
    }

    return 0;
}

static int parse_tcp(const cJSON *item, int index, check_def_t *d)
{
    d->type = CHECK_TCP;
    return parse_tcp_fields(item, index, d);
}


// HTTP
static int parse_http(const cJSON *item, int index, check_def_t *d)
{
    // HTTP embeds TCP fields
    d->type = CHECK_HTTP;
    if (parse_tcp_fields(item, index, d) != 0) return 1;

    const cJSON *url = cJSON_GetObjectItemCaseSensitive(item, "url");
    if (!cJSON_IsString(url) || url->valuestring[0] == '\0') {
        fprintf(stderr, "fetcher: HTTP check '%s' missing url - skipped\n", d->name);
        return 1;
    }

    snprintf(d->url, MAX_URL_LEN, "%s", url->valuestring);

    const cJSON *status = cJSON_GetObjectItemCaseSensitive(item, "status");
    if (cJSON_IsNumber(status)) {
        int sc = (int)status->valuedouble;
        if (sc < 100 || sc > 599) {
            fprintf(stderr, "fetcher: check '%s' invalid status_code %d - using 200\n",
                    d->name, sc);
            d->status_code = 200;
        } else {
            d->status_code = (unsigned int)sc;
        }
    } else {
        d->status_code = 200;
    }

    /* auth (bool), user, pass - flat fields matching Go model */
    const cJSON *auth_flag = cJSON_GetObjectItemCaseSensitive(item, "auth");
    d->auth = cJSON_IsTrue(auth_flag) ? 1 : 0;

    if (d->auth) {
        const cJSON *user = cJSON_GetObjectItemCaseSensitive(item, "user");
        const cJSON *pass = cJSON_GetObjectItemCaseSensitive(item, "pass");
        if (cJSON_IsString(user))
            snprintf(d->user, MAX_AUTH_LEN, "%s", user->valuestring);
        if (cJSON_IsString(pass))
            snprintf(d->pass, MAX_AUTH_LEN, "%s", pass->valuestring);
    }

    return 0;
}


int fetch_definitions(const char *url, check_type_t type,
                      check_def_t **out_defs, int *out_count)
{
    buf_t buf = { calloc(1, 1), 0 };
    if (!buf.data) return 1;

    CURL *curl = curl_easy_init();
    if (!curl) { free(buf.data); return 1; }

    curl_easy_setopt(curl, CURLOPT_URL, url);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_cb);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &buf);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 30L);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);

    CURLcode res = curl_easy_perform(curl);
    curl_easy_cleanup(curl);

    if (res != CURLE_OK) {
        fprintf(stderr, "fetcher: HTTP request failed: %s\n", curl_easy_strerror(res));
        free(buf.data);
        return 1;
    }

    cJSON *root = cJSON_Parse(buf.data);
    free(buf.data);

    if (!root) {
        fprintf(stderr, "fetcher: JSON parse error\n");
        return 1;
    }
    if (!cJSON_IsArray(root)) {
        fprintf(stderr, "fetcher: expected JSON array at root\n");
        cJSON_Delete(root);
        return 1;
    }

    int n = cJSON_GetArraySize(root);
    check_def_t *defs = calloc((size_t)(n > 0 ? n : 1), sizeof(check_def_t));
    if (!defs) { cJSON_Delete(root); return 1; }

    int (*parser)(const cJSON *, int, check_def_t *) =
        (type == CHECK_TCP) ? parse_tcp : parse_http;

    int count = 0;
    for (int i = 0; i < n; i++) {
        const cJSON *item = cJSON_GetArrayItem(root, i);
        if (parser(item, i, &defs[count]) == 0)
            count++;
    }

    cJSON_Delete(root);
    *out_defs  = defs;
    *out_count = count;
    return 0;
}
