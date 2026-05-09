#include <stdio.h>
#include <string.h>
#include "check_def.h"
#include "checker.h"
#include "reporter.h"

/* Stub de report_result para que el linker resuelva la referencia en checker.c
   sin necesitar la implementacion real (que hace curl). Los tests no
   ejercen run_check_vote, asi que este stub nunca se llama. */
void report_result(const char *report_url, const char *name, const char *ip,
                   int up, const vote_result_t *results, int num_results)
{
    (void)report_url; (void)name; (void)ip;
    (void)up; (void)results; (void)num_results;
}

/* Include cJSON.c antes de checker.c porque reporter.h lo necesita indirectamente */
#include "cJSON.c"

/* Include checker.c para acceder a ballot_create y las funciones static */
#include "checker.c"

#include "test_runner.h"

static check_def_t make_tcp_def(const char *name, const char *ip, unsigned int port)
{
    check_def_t d = {0};
    d.type    = CHECK_TCP;
    d.port    = port;
    d.timeout = DEFAULT_TIMEOUT;
    d.retries = 0;
    snprintf(d.name, MAX_NAME_LEN, "%s", name);
    snprintf(d.ip,   MAX_IP_LEN,   "%s", ip);
    return d;
}

static int test_ballot_create_valid(void)
{
    check_def_t def = make_tcp_def("servidor-tcp", "10.0.0.1", 80);

    check_ballot_t *ballot = ballot_create(&def, "http://api/update_health", 4);

    TEST_ASSERT(ballot != NULL,           "ballot_create deberia retornar no-NULL con def valido");
    TEST_ASSERT(ballot->num_voters == 4,  "num_voters deberia ser 4");
    TEST_ASSERT(ballot->votes_done == 0,  "votes_done deberia iniciarse en 0");
    TEST_ASSERT(ballot->results != NULL,  "results deberia ser un array valido");

    pthread_mutex_destroy(&ballot->lock);
    free(ballot->results);
    free(ballot);
    return 0;
}

static int test_ballot_create_copies_def(void)
{
    check_def_t def = make_tcp_def("mi-servidor", "172.16.0.5", 443);

    check_ballot_t *ballot = ballot_create(&def, "http://api/update_health", 1);

    TEST_ASSERT(ballot != NULL, "ballot_create deberia retornar no-NULL");
    TEST_ASSERT(strcmp(ballot->def.name, "mi-servidor")  == 0, "def.name deberia copiarse correctamente");
    TEST_ASSERT(strcmp(ballot->def.ip,   "172.16.0.5")   == 0, "def.ip deberia copiarse correctamente");
    TEST_ASSERT(ballot->def.port    == 443,               "def.port deberia copiarse correctamente");
    TEST_ASSERT(ballot->def.timeout == DEFAULT_TIMEOUT,   "def.timeout deberia copiarse correctamente");
    TEST_ASSERT(ballot->def.type    == CHECK_TCP,         "def.type deberia copiarse correctamente");

    pthread_mutex_destroy(&ballot->lock);
    free(ballot->results);
    free(ballot);
    return 0;
}

static int test_ballot_create_single_voter(void)
{
    check_def_t def = make_tcp_def("nodo-unico", "10.0.0.9", 22);

    check_ballot_t *ballot = ballot_create(&def, "http://api/update_health", 1);

    TEST_ASSERT(ballot != NULL,          "ballot_create con 1 voter deberia retornar no-NULL");
    TEST_ASSERT(ballot->num_voters == 1, "num_voters deberia ser 1");
    TEST_ASSERT(ballot->results != NULL, "results deberia estar asignado");

    pthread_mutex_destroy(&ballot->lock);
    free(ballot->results);
    free(ballot);
    return 0;
}

static int test_ballot_create_http_def(void)
{
    check_def_t def = {0};
    def.type    = CHECK_HTTP;
    def.port    = 80;
    def.timeout = DEFAULT_TIMEOUT;
    def.status_code = 200;
    snprintf(def.name, MAX_NAME_LEN, "api-http");
    snprintf(def.ip,   MAX_IP_LEN,   "10.0.0.1");
    snprintf(def.url,  MAX_URL_LEN,  "http://10.0.0.1/health");

    check_ballot_t *ballot = ballot_create(&def, "http://api/update_health", 2);

    TEST_ASSERT(ballot != NULL,                   "ballot_create con def HTTP deberia retornar no-NULL");
    TEST_ASSERT(ballot->def.type == CHECK_HTTP,   "def.type deberia ser CHECK_HTTP");
    TEST_ASSERT(ballot->def.status_code == 200,   "def.status_code deberia copiarse correctamente");
    TEST_ASSERT(ballot->num_voters == 2,          "num_voters deberia ser 2");

    pthread_mutex_destroy(&ballot->lock);
    free(ballot->results);
    free(ballot);
    return 0;
}

int main(void)
{
    RUN_TEST(test_ballot_create_valid);
    RUN_TEST(test_ballot_create_copies_def);
    RUN_TEST(test_ballot_create_single_voter);
    RUN_TEST(test_ballot_create_http_def);
    TEST_RESULTS();
}
