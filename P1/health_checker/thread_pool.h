#ifndef THREAD_POOL_H
#define THREAD_POOL_H

typedef struct thread_pool thread_pool_t;

/* Create a fixed-size thread pool.  Returns NULL on failure. */
thread_pool_t *pool_create(int num_threads);

/* Submit func(arg) to the pool.  func is responsible for freeing arg. */
void pool_submit(thread_pool_t *pool, void (*func)(void *), void *arg);

/* Block until all currently-submitted jobs have finished. */
void pool_wait(thread_pool_t *pool);

/* Signal workers to stop, wait for them to finish, and free the pool. */
void pool_destroy(thread_pool_t *pool);

#endif /* THREAD_POOL_H */
