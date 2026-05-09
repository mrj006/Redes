#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <signal.h>
#include <unistd.h>
#include <ctype.h>
#include <curl/curl.h>
#include "check_def.h"
#include "thread_pool.h"
#include "fetcher.h"
#include "checker.h"

static volatile sig_atomic_t g_running = 1;

static void handle_signal(int sig)
{
    (void)sig;
    g_running = 0;
}

/*
 * Parse WORKERS env var: "[[US,30],[CA,40],[MX,50]]"
 * Returns number of workers parsed (0 on error).
 */
static int parse_workers_env(const char *env, worker_config_t *configs, int max)
{
    const char *p = env;
    int count = 0;

    /* skip leading whitespace and outer '[' */
    while (*p && isspace((unsigned char)*p)) p++;
    if (*p != '[') return 0;
    p++;

    while (*p && count < max) {
        /* skip whitespace/commas between entries */
        while (*p && (*p == ',' || isspace((unsigned char)*p))) p++;
        if (*p == ']') break;  /* end of outer array */
        if (*p != '[') return 0;
        p++;

        /* parse country code (2 alpha chars) */
        while (*p && isspace((unsigned char)*p)) p++;
        if (!isalpha((unsigned char)p[0]) || !isalpha((unsigned char)p[1]))
            return 0;
        configs[count].country[0] = (char)toupper((unsigned char)p[0]);
        configs[count].country[1] = (char)toupper((unsigned char)p[1]);
        configs[count].country[2] = '\0';
        p += 2;

        /* skip comma */
        while (*p && isspace((unsigned char)*p)) p++;
        if (*p != ',') return 0;
        p++;

        /* parse penalty (integer) */
        while (*p && isspace((unsigned char)*p)) p++;
        char *endptr;
        unsigned long penalty = strtoul(p, &endptr, 10);
        if (endptr == p) return 0;
        configs[count].penalty_ms = (unsigned int)penalty;
        p = endptr;

        /* skip to closing ']' */
        while (*p && isspace((unsigned char)*p)) p++;
        if (*p != ']') return 0;
        p++;

        count++;
    }

    return count;
}

int main(void)
{
    // ENV VARS
    const char *tcp_checks_url = getenv("TCP_CHECKS_URL");
    const char *http_checks_url = getenv("HTTP_CHECKS_URL");
    const char *report_url = getenv("REPORT_URL");
    const char *workers_str = getenv("WORKERS");
    const char *cycle_interval_str = getenv("CYCLE_INTERVAL");

    if (!tcp_checks_url) {
        fprintf(stderr, "ERROR: TCP_CHECKS_URL is not set\n");
        return 1;
    }

    if (!http_checks_url) {
        fprintf(stderr, "ERROR: HTTP_CHECKS_URL is not set\n");
        return 1;
    }

    if (!report_url) {
        fprintf(stderr, "ERROR: REPORT_URL is not set\n");
        return 1;
    }

    if (!workers_str) {
        fprintf(stderr, "ERROR: WORKERS is not set\n");
        return 1;
    }

    worker_config_t worker_configs[MAX_WORKERS];
    int num_workers = parse_workers_env(workers_str, worker_configs, MAX_WORKERS);
    if (num_workers <= 0) {
        fprintf(stderr, "ERROR: WORKERS format invalid. Expected: [[CC,penalty],...]\n");
        return 1;
    }

    int cycle_interval = 600;   /* default: 10 minutes */
    if (cycle_interval_str) {
        cycle_interval = atoi(cycle_interval_str);
        if (cycle_interval <= 0) {
            fprintf(stderr, "ERROR: CYCLE_INTERVAL must be a positive integer\n");
            return 1;
        }
    }

    // Signals
    struct sigaction sa;
    memset(&sa, 0, sizeof(sa));
    sa.sa_handler = handle_signal;
    sigaction(SIGTERM, &sa, NULL);
    sigaction(SIGINT,  &sa, NULL);
    signal(SIGPIPE, SIG_IGN); // Avoids crash writing to a socket

    if (curl_global_init(CURL_GLOBAL_ALL) != 0) {
        fprintf(stderr, "ERROR: curl_global_init failed\n");
        return 1;
    }

    // Workers pool
    thread_pool_t *pool = pool_create(num_workers);

    if (!pool) {
        fprintf(stderr, "ERROR: failed to create thread pool\n");
        curl_global_cleanup();
        return 1;
    }

    printf("health_checker started (workers=%d, cycle_interval=%ds)\n",
        num_workers, cycle_interval);
    for (int i = 0; i < num_workers; i++)
        printf("  worker %d: country=%s penalty=%dms\n",
               i, worker_configs[i].country, worker_configs[i].penalty_ms);

    // Main loop
    while (g_running) {
        printf("Cycle start: fetching definitions\n");

        check_def_t *tcp_defs = NULL, *http_defs = NULL;
        int tcp_n = 0, http_n = 0;
        int tcp_ok = 0, http_ok = 0;

        tcp_ok = (fetch_definitions(tcp_checks_url, CHECK_TCP, &tcp_defs, &tcp_n) == 0);
        http_ok = (fetch_definitions(http_checks_url, CHECK_HTTP, &http_defs, &http_n) == 0);

        if (!tcp_ok && !http_ok) {
            fprintf(stderr, "Cycle skipped: both definition fetches failed\n");
        } else {
            int total = (tcp_ok ? tcp_n : 0) + (http_ok ? http_n : 0);
            printf("Dispatching %d check(s) (tcp=%d, http=%d) x %d workers each\n",
                   total, tcp_ok ? tcp_n : 0, http_ok ? http_n : 0, num_workers);

            if (tcp_ok) {
                for (int i = 0; i < tcp_n && g_running; i++) {
                    check_ballot_t *ballot = ballot_create(&tcp_defs[i], report_url, num_workers);
                    if (!ballot) {
                        fprintf(stderr, "malloc failed for ballot '%s' - skipping\n", tcp_defs[i].name);
                        continue;
                    }
                    for (int w = 0; w < num_workers; w++) {
                        vote_task_t *task = malloc(sizeof(vote_task_t));
                        if (!task) {
                            fprintf(stderr, "malloc failed for vote_task - skipping worker %d\n", w);
                            continue;
                        }
                        task->ballot = ballot;
                        task->voter_index = w;
                        memcpy(task->country, worker_configs[w].country, COUNTRY_CODE_LEN);
                        task->penalty_ms = worker_configs[w].penalty_ms;
                        pool_submit(pool, run_check_vote, task);
                    }
                }
            }

            if (http_ok) {
                for (int i = 0; i < http_n && g_running; i++) {
                    check_ballot_t *ballot = ballot_create(&http_defs[i], report_url, num_workers);
                    if (!ballot) {
                        fprintf(stderr, "malloc failed for ballot '%s' - skipping\n", http_defs[i].name);
                        continue;
                    }
                    for (int w = 0; w < num_workers; w++) {
                        vote_task_t *task = malloc(sizeof(vote_task_t));
                        if (!task) {
                            fprintf(stderr, "malloc failed for vote_task - skipping worker %d\n", w);
                            continue;
                        }
                        task->ballot = ballot;
                        task->voter_index = w;
                        memcpy(task->country, worker_configs[w].country, COUNTRY_CODE_LEN);
                        task->penalty_ms = worker_configs[w].penalty_ms;
                        pool_submit(pool, run_check_vote, task);
                    }
                }
            }

            pool_wait(pool);
            printf("Cycle complete\n");
        }

        free(tcp_defs);
        free(http_defs);

        // Sleep 1 seconds for as long as cycle_interval to handle graceful shutdown between cycles
        for (int i = 0; i < cycle_interval && g_running; i++)
            sleep(1);
    }

    printf("Shutting down...\n");
    pool_destroy(pool);
    curl_global_cleanup();

    return 0;
}
