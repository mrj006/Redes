#include <stdio.h>
#include <string.h>
#include "check_def.h"

/* Include cJSON implementation before fetcher (fetcher.c includes cJSON.h which has guards) */
#include "cJSON.c"

/* Include fetcher implementation to access static parse_tcp / parse_http */
#include "fetcher.c"

#include "test_runner.h"

static int test_parse_tcp_valid(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name", "servidor-principal");
    cJSON_AddStringToObject(obj, "ip", "192.168.1.10");
    cJSON_AddNumberToObject(obj, "port", 80);
    cJSON_AddNumberToObject(obj, "timeout", 3000);
    cJSON_AddNumberToObject(obj, "retries", 2);

    check_def_t d = {0};
    int ret = parse_tcp(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret == 0,            "parse_tcp deberia retornar 0 con JSON valido");
    TEST_ASSERT(d.type == CHECK_TCP, "type deberia ser CHECK_TCP");
    TEST_ASSERT(strcmp(d.name, "servidor-principal") == 0, "name deberia coincidir");
    TEST_ASSERT(strcmp(d.ip,   "192.168.1.10")       == 0, "ip deberia coincidir");
    TEST_ASSERT(d.port    == 80,   "port deberia ser 80");
    TEST_ASSERT(d.timeout == 3000, "timeout deberia ser 3000");
    TEST_ASSERT(d.retries == 2,    "retries deberia ser 2");
    return 0;
}

static int test_parse_tcp_missing_ip(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name", "servidor-sin-ip");
    cJSON_AddNumberToObject(obj, "port", 80);

    check_def_t d = {0};
    int ret = parse_tcp(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret != 0, "parse_tcp deberia fallar cuando falta el campo ip");
    return 0;
}

static int test_parse_tcp_port_out_of_range(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name", "servidor-puerto-invalido");
    cJSON_AddStringToObject(obj, "ip", "1.2.3.4");
    cJSON_AddNumberToObject(obj, "port", 99999);

    check_def_t d = {0};
    int ret = parse_tcp(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret != 0, "parse_tcp deberia fallar con port > 65535");
    return 0;
}

static int test_parse_tcp_defaults(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name", "servidor-defaults");
    cJSON_AddStringToObject(obj, "ip", "10.0.0.1");
    cJSON_AddNumberToObject(obj, "port", 443);

    check_def_t d = {0};
    int ret = parse_tcp(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret == 0,                    "parse_tcp deberia retornar 0");
    TEST_ASSERT(d.timeout == DEFAULT_TIMEOUT, "timeout deberia usar DEFAULT_TIMEOUT cuando no se especifica");
    TEST_ASSERT(d.retries == 0,              "retries deberia ser 0 cuando no se especifica");
    TEST_ASSERT(d.interval == 0,             "interval deberia ser 0 cuando no se especifica");
    return 0;
}

static int test_parse_http_valid(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name",   "api-health");
    cJSON_AddStringToObject(obj, "ip",     "10.0.0.2");
    cJSON_AddNumberToObject(obj, "port",   8080);
    cJSON_AddStringToObject(obj, "url",    "http://10.0.0.2:8080/health");
    cJSON_AddNumberToObject(obj, "status", 200);
    cJSON_AddFalseToObject(obj,  "auth");

    check_def_t d = {0};
    int ret = parse_http(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret == 0,             "parse_http deberia retornar 0 con JSON valido");
    TEST_ASSERT(d.type == CHECK_HTTP, "type deberia ser CHECK_HTTP");
    TEST_ASSERT(strcmp(d.url, "http://10.0.0.2:8080/health") == 0, "url deberia coincidir");
    TEST_ASSERT(d.status_code == 200, "status_code deberia ser 200");
    TEST_ASSERT(d.auth == 0,          "auth deberia ser 0");
    return 0;
}

static int test_parse_http_missing_url(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name", "api-sin-url");
    cJSON_AddStringToObject(obj, "ip",   "10.0.0.3");
    cJSON_AddNumberToObject(obj, "port", 80);

    check_def_t d = {0};
    int ret = parse_http(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret != 0, "parse_http deberia fallar cuando falta el campo url");
    return 0;
}

static int test_parse_tcp_port_zero(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name", "servidor-puerto-cero");
    cJSON_AddStringToObject(obj, "ip",   "1.2.3.4");
    cJSON_AddNumberToObject(obj, "port", 0);

    check_def_t d = {0};
    int ret = parse_tcp(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret != 0, "parse_tcp deberia fallar con port=0 (invalido, < 1)");
    return 0;
}

static int test_parse_tcp_missing_name(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "ip",   "1.2.3.4");
    cJSON_AddNumberToObject(obj, "port", 80);

    check_def_t d = {0};
    int ret = parse_tcp(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret != 0, "parse_tcp deberia fallar cuando falta el campo name");
    return 0;
}

static int test_parse_tcp_timeout_clamped(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name",    "servidor-timeout-alto");
    cJSON_AddStringToObject(obj, "ip",      "1.2.3.4");
    cJSON_AddNumberToObject(obj, "port",    80);
    cJSON_AddNumberToObject(obj, "timeout", 999999);

    check_def_t d = {0};
    int ret = parse_tcp(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret == 0,                  "parse_tcp deberia retornar 0");
    TEST_ASSERT(d.timeout == MAX_TIMEOUT,  "timeout deberia clampearse a MAX_TIMEOUT cuando se excede");
    return 0;
}

static int test_parse_tcp_retries_clamped(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name",    "servidor-retries-altos");
    cJSON_AddStringToObject(obj, "ip",      "1.2.3.4");
    cJSON_AddNumberToObject(obj, "port",    80);
    cJSON_AddNumberToObject(obj, "retries", 999);

    check_def_t d = {0};
    int ret = parse_tcp(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret == 0,                  "parse_tcp deberia retornar 0");
    TEST_ASSERT(d.retries == MAX_RETRIES,  "retries deberia clampearse a MAX_RETRIES cuando se excede");
    return 0;
}

static int test_parse_http_status_default(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name", "api-sin-status");
    cJSON_AddStringToObject(obj, "ip",   "10.0.0.2");
    cJSON_AddNumberToObject(obj, "port", 80);
    cJSON_AddStringToObject(obj, "url",  "http://10.0.0.2/health");

    check_def_t d = {0};
    int ret = parse_http(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret == 0,              "parse_http deberia retornar 0");
    TEST_ASSERT(d.status_code == 200,  "status_code deberia ser 200 por defecto cuando no se especifica");
    return 0;
}

static int test_parse_http_with_auth(void)
{
    cJSON *obj = cJSON_CreateObject();
    cJSON_AddStringToObject(obj, "name",   "api-con-auth");
    cJSON_AddStringToObject(obj, "ip",     "10.0.0.3");
    cJSON_AddNumberToObject(obj, "port",   443);
    cJSON_AddStringToObject(obj, "url",    "https://10.0.0.3/secure");
    cJSON_AddTrueToObject(obj,   "auth");
    cJSON_AddStringToObject(obj, "user",   "admin");
    cJSON_AddStringToObject(obj, "pass",   "secreto");

    check_def_t d = {0};
    int ret = parse_http(obj, 0, &d);
    cJSON_Delete(obj);

    TEST_ASSERT(ret == 0,                           "parse_http deberia retornar 0 con auth valido");
    TEST_ASSERT(d.auth == 1,                        "auth deberia ser 1");
    TEST_ASSERT(strcmp(d.user, "admin")   == 0,     "user deberia copiarse correctamente");
    TEST_ASSERT(strcmp(d.pass, "secreto") == 0,     "pass deberia copiarse correctamente");
    return 0;
}

int main(void)
{
    RUN_TEST(test_parse_tcp_valid);
    RUN_TEST(test_parse_tcp_missing_ip);
    RUN_TEST(test_parse_tcp_port_out_of_range);
    RUN_TEST(test_parse_tcp_defaults);
    RUN_TEST(test_parse_tcp_port_zero);
    RUN_TEST(test_parse_tcp_missing_name);
    RUN_TEST(test_parse_tcp_timeout_clamped);
    RUN_TEST(test_parse_tcp_retries_clamped);
    RUN_TEST(test_parse_http_valid);
    RUN_TEST(test_parse_http_missing_url);
    RUN_TEST(test_parse_http_status_default);
    RUN_TEST(test_parse_http_with_auth);
    TEST_RESULTS();
}
