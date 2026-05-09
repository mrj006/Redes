#ifndef CHECKER_H
#define CHECKER_H

#include <pthread.h>
#include "check_def.h"

/*
 * Shared ballot for majority-vote health checks.
 * One ballot is created per check definition; all worker threads receive a
 * vote_task_t pointing to the same ballot.  Each worker runs the check
 * independently, records its result (with country + penalized RTT), and
 * the last worker computes simple majority and reports.
 */
typedef struct {
    check_def_t     def;
    const char     *report_url;
    int             num_voters;
    int             votes_done;
    vote_result_t  *results;        /* array[num_voters] */
    pthread_mutex_t lock;
} check_ballot_t;

/*
 * Per-task payload submitted to the thread pool.
 * Each task carries the shared ballot + the voter's identity.
 */
typedef struct {
    check_ballot_t *ballot;
    int             voter_index;
    char            country[COUNTRY_CODE_LEN];
    unsigned int    penalty_ms;
} vote_task_t;

/*
 * Allocate and initialize a ballot for a given check.
 * num_voters is the number of workers that will vote.
 * Returns NULL on failure.
 */
check_ballot_t *ballot_create(const check_def_t *def, const char *report_url,
                              int num_voters);

/*
 * Thread-pool job function.
 * Runs the check, records the penalized RTT, and votes.
 * The last voter computes majority and reports.
 * arg is a heap-allocated vote_task_t (freed by this function).
 */
void run_check_vote(void *arg);

#endif /* CHECKER_H */
