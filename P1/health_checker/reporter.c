#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <curl/curl.h>
#include "cJSON.h"
#include "reporter.h"

typedef struct {
    char  *data;
    size_t len;
} resp_buf_t;

static size_t capture_write(void *buf, size_t size, size_t nmemb, void *userp)
{
    size_t total = size * nmemb;
    resp_buf_t *rb = (resp_buf_t *)userp;
    char *tmp = realloc(rb->data, rb->len + total + 1);
    if (!tmp) return 0;
    rb->data = tmp;
    memcpy(rb->data + rb->len, buf, total);
    rb->len += total;
    rb->data[rb->len] = '\0';
    return total;
}

void report_result(const char *report_url, const char *name, const char *ip,
                   int up, const vote_result_t *results, int num_results)
{
    cJSON *body = cJSON_CreateObject();
    if (!body) {
        fprintf(stderr, "reporter: cJSON_CreateObject failed (name=%s)\n", name);
        return;
    }
    cJSON_AddStringToObject(body, "name", name);
    cJSON_AddStringToObject(body, "ip", ip);
    cJSON_AddBoolToObject(body, "up", up);

    /* Build results array */
    cJSON *arr = cJSON_AddArrayToObject(body, "results");
    if (arr) {
        for (int i = 0; i < num_results; i++) {
            cJSON *entry = cJSON_CreateObject();
            if (!entry) continue;
            cJSON_AddStringToObject(entry, "country", results[i].country);
            cJSON_AddBoolToObject(entry, "up", results[i].up);
            cJSON_AddNumberToObject(entry, "rtt_ms", (double)results[i].rtt_ms);
            cJSON_AddItemToArray(arr, entry);
        }
    }

    char *json_str = cJSON_PrintUnformatted(body);
    cJSON_Delete(body);
    if (!json_str) {
        fprintf(stderr, "reporter: cJSON_PrintUnformatted failed (name=%s)\n", name);
        return;
    }

    CURL *curl = curl_easy_init();
    if (!curl) {
        fprintf(stderr, "reporter: curl_easy_init failed (name=%s)\n", name);
        free(json_str);
        return;
    }

    struct curl_slist *headers = NULL;
    headers = curl_slist_append(headers, "Content-Type: application/json");

    const char *api_user = getenv("DNS_API_USER");
    const char *api_key = getenv("DNS_API_KEY");

    if (!(api_user && api_key)) {
        fprintf(stderr, "reporter: DNS_API_USER or DNS_API_KEY not set\n");
        curl_easy_cleanup(curl);
        free(json_str);
        return;
    }

    char full_url[2048];
    const char *sep = strchr(report_url, '?') ? "&" : "?";
    snprintf(full_url, sizeof(full_url), "%s%suser=%s&token=%s", report_url, sep, api_user, api_key);

    curl_easy_setopt(curl, CURLOPT_URL, full_url);
    curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, "PUT");
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, json_str);
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 10L);

    resp_buf_t rb = { .data = NULL, .len = 0 };
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, capture_write);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &rb);

    CURLcode res = curl_easy_perform(curl);

    if (res != CURLE_OK) {
        fprintf(stderr, "reporter: PUT failed (name=%s): %s\n", name, curl_easy_strerror(res));
    } else {
        long http_code = 0;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &http_code);
        if (http_code < 200 || http_code >= 300)
            fprintf(stderr, "reporter: PUT failed (name=%s): HTTP %ld\n%s\n",
                    name, http_code, rb.data ? rb.data : "(no body)");
    }

    free(rb.data);
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    free(json_str);
}
