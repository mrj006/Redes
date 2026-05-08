#include "http_checker.h"
#include <curl/curl.h>
#include <stdio.h>

static size_t discard_body(void* ptr, size_t size, size_t nmemb, void* data) {
    (void)ptr; (void)data;
    return size * nmemb;
}

CheckResult http_check(const char* base_url, const char* path,
                       int timeout_ms,
                       const int* expected_codes, int n_codes,
                       const char* basic_auth,
                       const char* host) {
    CheckResult result = {false, -1};

    char url[2048];
    snprintf(url, sizeof(url), "%s%s", base_url, path ? path : "/");

    CURL* curl = curl_easy_init();
    if (!curl) return result;

    struct curl_slist* headers = NULL;
    if (host && host[0] != '\0') {
        char host_header[512];
        snprintf(host_header, sizeof(host_header), "Host: %s", host);
        headers = curl_slist_append(headers, host_header);
        curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
    }

    curl_easy_setopt(curl, CURLOPT_URL, url);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, discard_body);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, (long)timeout_ms);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 0L);

    if (basic_auth && basic_auth[0] != '\0')
        curl_easy_setopt(curl, CURLOPT_USERPWD, basic_auth);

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

    if (headers) curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    return result;
}
