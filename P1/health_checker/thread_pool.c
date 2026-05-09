#include <stdio.h>
#include <stdlib.h>
#include <pthread.h>
#include "thread_pool.h"

#define INITIAL_QUEUE_CAP 256

typedef struct {
    void (*func)(void *);
    void *arg;
} task_t;

struct thread_pool {
    pthread_t      *threads;
    int             num_threads;

    task_t         *queue;
    int             queue_head;
    int             queue_tail;
    int             queue_size;
    int             queue_cap;

    pthread_mutex_t mutex;
    pthread_cond_t  cond_work;  /* signaled when queue gains a task    */
    pthread_cond_t  cond_idle;  /* signaled when pending reaches zero  */

    int             pending;    /* tasks submitted but not yet done   */
    int             shutdown;
};

/* ------------------------------------------------------------------ */
static void *worker_func(void *arg)
{
    thread_pool_t *pool = (thread_pool_t *)arg;

    for (;;) {
        pthread_mutex_lock(&pool->mutex);

        while (pool->queue_size == 0 && !pool->shutdown)
            pthread_cond_wait(&pool->cond_work, &pool->mutex);

        if (pool->shutdown && pool->queue_size == 0) {
            pthread_mutex_unlock(&pool->mutex);
            break;
        }

        task_t task = pool->queue[pool->queue_head];
        pool->queue_head = (pool->queue_head + 1) % pool->queue_cap;
        pool->queue_size--;

        pthread_mutex_unlock(&pool->mutex);

        task.func(task.arg);

        pthread_mutex_lock(&pool->mutex);
        pool->pending--;
        if (pool->pending == 0)
            pthread_cond_broadcast(&pool->cond_idle);
        pthread_mutex_unlock(&pool->mutex);
    }

    return NULL;
}

/* ------------------------------------------------------------------ */
thread_pool_t *pool_create(int num_threads)
{
    if (num_threads <= 0) return NULL;

    thread_pool_t *pool = calloc(1, sizeof(*pool));
    if (!pool) return NULL;

    pool->queue_cap = INITIAL_QUEUE_CAP;
    pool->queue = malloc(sizeof(task_t) * (size_t)pool->queue_cap);
    if (!pool->queue) { free(pool); return NULL; }

    if (pthread_mutex_init(&pool->mutex, NULL) != 0) goto err_queue;
    if (pthread_cond_init(&pool->cond_work, NULL) != 0) goto err_mutex;
    if (pthread_cond_init(&pool->cond_idle, NULL) != 0) goto err_cond_work;

    pool->threads = malloc(sizeof(pthread_t) * (size_t)num_threads);
    if (!pool->threads) goto err_cond_idle;

    pool->num_threads = 0;
    for (int i = 0; i < num_threads; i++) {
        if (pthread_create(&pool->threads[i], NULL, worker_func, pool) != 0) {
            fprintf(stderr, "pool_create: failed to create thread %d\n", i);
            break;
        }
        pool->num_threads++;
    }

    if (pool->num_threads == 0) {
        free(pool->threads);
        goto err_cond_idle;
    }

    return pool;

err_cond_idle:  pthread_cond_destroy(&pool->cond_idle);
err_cond_work:  pthread_cond_destroy(&pool->cond_work);
err_mutex:      pthread_mutex_destroy(&pool->mutex);
err_queue:      free(pool->queue); free(pool);
    return NULL;
}

/* ------------------------------------------------------------------ */
void pool_submit(thread_pool_t *pool, void (*func)(void *), void *arg)
{
    pthread_mutex_lock(&pool->mutex);

    if (pool->shutdown) {
        pthread_mutex_unlock(&pool->mutex);
        return;
    }

    /* Grow the circular buffer if needed */
    if (pool->queue_size == pool->queue_cap) {
        int new_cap = pool->queue_cap * 2;
        task_t *nq = malloc(sizeof(task_t) * (size_t)new_cap);
        if (!nq) {
            fprintf(stderr, "pool_submit: queue grow failed - task dropped\n");
            pthread_mutex_unlock(&pool->mutex);
            return;
        }
        for (int i = 0; i < pool->queue_size; i++)
            nq[i] = pool->queue[(pool->queue_head + i) % pool->queue_cap];
        free(pool->queue);
        pool->queue      = nq;
        pool->queue_head = 0;
        pool->queue_tail = pool->queue_size;
        pool->queue_cap  = new_cap;
    }

    pool->queue[pool->queue_tail] = (task_t){ func, arg };
    pool->queue_tail = (pool->queue_tail + 1) % pool->queue_cap;
    pool->queue_size++;
    pool->pending++;

    pthread_cond_signal(&pool->cond_work);
    pthread_mutex_unlock(&pool->mutex);
}

/* ------------------------------------------------------------------ */
void pool_wait(thread_pool_t *pool)
{
    pthread_mutex_lock(&pool->mutex);
    while (pool->pending > 0)
        pthread_cond_wait(&pool->cond_idle, &pool->mutex);
    pthread_mutex_unlock(&pool->mutex);
}

/* ------------------------------------------------------------------ */
void pool_destroy(thread_pool_t *pool)
{
    if (!pool) return;

    pthread_mutex_lock(&pool->mutex);
    pool->shutdown = 1;
    pthread_cond_broadcast(&pool->cond_work);
    pthread_mutex_unlock(&pool->mutex);

    for (int i = 0; i < pool->num_threads; i++)
        pthread_join(pool->threads[i], NULL);

    pthread_cond_destroy(&pool->cond_idle);
    pthread_cond_destroy(&pool->cond_work);
    pthread_mutex_destroy(&pool->mutex);
    free(pool->threads);
    free(pool->queue);
    free(pool);
}
