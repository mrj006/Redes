#include <stdio.h>
#include <stdlib.h>
#include <stdatomic.h>
#include "thread_pool.h"
#include "test_runner.h"

static atomic_int counter;

static void increment_counter(void *arg)
{
    (void)arg;
    atomic_fetch_add(&counter, 1);
}

static int test_pool_create_valid(void)
{
    thread_pool_t *pool = pool_create(4);
    TEST_ASSERT(pool != NULL, "pool_create(4) deberia retornar no-NULL");
    pool_destroy(pool);
    return 0;
}

static int test_pool_submit_executes(void)
{
    atomic_store(&counter, 0);
    thread_pool_t *pool = pool_create(2);
    TEST_ASSERT(pool != NULL, "pool_create fallo");

    pool_submit(pool, increment_counter, NULL);
    pool_wait(pool);

    TEST_ASSERT(atomic_load(&counter) == 1, "la tarea deberia haber ejecutado exactamente una vez");
    pool_destroy(pool);
    return 0;
}

static int test_pool_submit_multiple(void)
{
    atomic_store(&counter, 0);
    thread_pool_t *pool = pool_create(4);
    TEST_ASSERT(pool != NULL, "pool_create fallo");

    for (int i = 0; i < 50; i++)
        pool_submit(pool, increment_counter, NULL);
    pool_wait(pool);

    TEST_ASSERT(atomic_load(&counter) == 50, "las 50 tareas deberian haber ejecutado");
    pool_destroy(pool);
    return 0;
}

static int test_pool_destroy_clean(void)
{
    thread_pool_t *pool = pool_create(4);
    TEST_ASSERT(pool != NULL, "pool_create fallo");
    pool_destroy(pool);
    return 0;
}

int main(void)
{
    RUN_TEST(test_pool_create_valid);
    RUN_TEST(test_pool_submit_executes);
    RUN_TEST(test_pool_submit_multiple);
    RUN_TEST(test_pool_destroy_clean);
    TEST_RESULTS();
}
