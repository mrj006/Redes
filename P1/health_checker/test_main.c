#include <string.h>
#include "check_def.h"

/* Renombrar main() de main.c para evitar conflicto con el main() de este test */
#define main health_checker_main
#include "main.c"
#undef main

#include "test_runner.h"

static int test_parse_workers_valid(void)
{
    worker_config_t configs[MAX_WORKERS];
    int n = parse_workers_env("[[CR,100],[US,30]]", configs, MAX_WORKERS);

    TEST_ASSERT(n == 2,                              "deberia parsear 2 workers");
    TEST_ASSERT(strcmp(configs[0].country, "CR") == 0, "primer pais deberia ser CR");
    TEST_ASSERT(configs[0].penalty_ms == 100,        "primer penalty deberia ser 100");
    TEST_ASSERT(strcmp(configs[1].country, "US") == 0, "segundo pais deberia ser US");
    TEST_ASSERT(configs[1].penalty_ms == 30,         "segundo penalty deberia ser 30");
    return 0;
}

static int test_parse_workers_single(void)
{
    worker_config_t configs[MAX_WORKERS];
    int n = parse_workers_env("[[MX,0]]", configs, MAX_WORKERS);

    TEST_ASSERT(n == 1,                              "deberia parsear 1 worker");
    TEST_ASSERT(strcmp(configs[0].country, "MX") == 0, "pais deberia ser MX");
    TEST_ASSERT(configs[0].penalty_ms == 0,          "penalty deberia ser 0");
    return 0;
}

static int test_parse_workers_lowercase(void)
{
    worker_config_t configs[MAX_WORKERS];
    int n = parse_workers_env("[[cr,100]]", configs, MAX_WORKERS);

    TEST_ASSERT(n == 1,                              "deberia parsear 1 worker con codigo en minusculas");
    TEST_ASSERT(strcmp(configs[0].country, "CR") == 0, "pais deberia convertirse a mayusculas");
    return 0;
}

static int test_parse_workers_invalid_format(void)
{
    worker_config_t configs[MAX_WORKERS];
    int n = parse_workers_env("CR,100", configs, MAX_WORKERS);

    TEST_ASSERT(n == 0, "deberia retornar 0 con formato invalido (sin corchetes externos)");
    return 0;
}

static int test_parse_workers_empty_array(void)
{
    worker_config_t configs[MAX_WORKERS];
    int n = parse_workers_env("[]", configs, MAX_WORKERS);

    TEST_ASSERT(n == 0, "deberia retornar 0 con arreglo vacio");
    return 0;
}

static int test_parse_workers_with_spaces(void)
{
    worker_config_t configs[MAX_WORKERS];
    int n = parse_workers_env("[ [ US , 50 ] ]", configs, MAX_WORKERS);

    TEST_ASSERT(n == 1,                              "deberia parsear 1 worker con espacios");
    TEST_ASSERT(strcmp(configs[0].country, "US") == 0, "pais deberia ser US");
    TEST_ASSERT(configs[0].penalty_ms == 50,         "penalty deberia ser 50");
    return 0;
}

int main(void)
{
    RUN_TEST(test_parse_workers_valid);
    RUN_TEST(test_parse_workers_single);
    RUN_TEST(test_parse_workers_lowercase);
    RUN_TEST(test_parse_workers_invalid_format);
    RUN_TEST(test_parse_workers_empty_array);
    RUN_TEST(test_parse_workers_with_spaces);
    TEST_RESULTS();
}
