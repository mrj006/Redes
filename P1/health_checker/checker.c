#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <time.h>
#include <unistd.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netdb.h>
#include <fcntl.h>
#include <sys/select.h>
#include <curl/curl.h>
#include "check_def.h"
#include "checker.h"
#include "reporter.h"

// TCP
static int do_tcp_check(const check_def_t *def, unsigned long *rtt_ms_out)
{
    *rtt_ms_out = 0;
    struct timespec t_start, t_end;
    struct addrinfo hints, *res = NULL;
    memset(&hints, 0, sizeof(hints));
    hints.ai_family   = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;

    char port_str[8];
    snprintf(port_str, sizeof(port_str), "%d", def->port);

    int err = getaddrinfo(def->ip, port_str, &hints, &res);
    if (err != 0) {
        fprintf(stderr, "TCP [%s]: getaddrinfo: %s\n", def->name, gai_strerror(err));
        return 0;
    }

    int sock = socket(res->ai_family, res->ai_socktype, res->ai_protocol);
    if (sock < 0) {
        fprintf(stderr, "TCP [%s]: socket: %s\n", def->name, strerror(errno));
        freeaddrinfo(res);
        return 0;
    }

    // Round-trip calculation
    struct timeval tv;
    tv.tv_sec  = def->timeout / 1000;
    tv.tv_usec = (def->timeout % 1000) * 1000;
    setsockopt(sock, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(sock, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    /* Non-blocking connect so we can enforce connect timeout with select() */
    int flags = fcntl(sock, F_GETFL, 0);
    if (flags < 0 || fcntl(sock, F_SETFL, flags | O_NONBLOCK) < 0) {
        fprintf(stderr, "TCP [%s]: fcntl: %s\n", def->name, strerror(errno));
        close(sock);
        freeaddrinfo(res);
        return 0;
    }

    clock_gettime(CLOCK_MONOTONIC, &t_start);
    int ret = connect(sock, res->ai_addr, res->ai_addrlen);
    freeaddrinfo(res);

    int connected = 0;

    if (ret == 0) {
        clock_gettime(CLOCK_MONOTONIC, &t_end);
        connected = 1;
    } else if (errno == EINPROGRESS) {
        fd_set wfds;
        FD_ZERO(&wfds);
        FD_SET(sock, &wfds);

        int sel = select(sock + 1, NULL, &wfds, NULL, &tv);
        if (sel > 0) {
            int so_err = 0;
            socklen_t so_len = sizeof(so_err);
            getsockopt(sock, SOL_SOCKET, SO_ERROR, &so_err, &so_len);
            if (so_err == 0) {
                clock_gettime(CLOCK_MONOTONIC, &t_end);
                connected = 1;
            } else {
                fprintf(stderr, "TCP [%s]: connect error: %s\n", def->name, strerror(so_err));
            }
        } else if (sel == 0) {
            fprintf(stderr, "TCP [%s]: connect timed out\n", def->name);
        } else {
            fprintf(stderr, "TCP [%s]: select: %s\n", def->name, strerror(errno));
        }
    } else {
        fprintf(stderr, "TCP [%s]: connect: %s\n", def->name, strerror(errno));
    }

    if (connected)
        *rtt_ms_out = (unsigned long)((t_end.tv_sec  - t_start.tv_sec)  * 1000L + (t_end.tv_nsec - t_start.tv_nsec) / 1000000L);

    close(sock);
    return connected;
}

// HTTP
static size_t null_write(void *buf, size_t size, size_t nmemb, void *userp)
{
    (void)buf; (void)userp;
    return size * nmemb;
}

static int do_http_check(const check_def_t *def, unsigned long *rtt_ms_out)
{
    *rtt_ms_out = 0;
    CURL *curl = curl_easy_init();
    if (!curl) {
        fprintf(stderr, "HTTP [%s]: curl_easy_init failed\n", def->name);
        return 0;
    }

    curl_easy_setopt(curl, CURLOPT_URL, def->url);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, (long)def->timeout);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, null_write);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
    curl_easy_setopt(curl, CURLOPT_MAXREDIRS, 10L);

    if (!(def->port > 0 && def->port < 65536)) {
        fprintf(stderr, "HTTP [%s]: invalid port %u\n", def->name, def->port);
        curl_easy_cleanup(curl);
        return 0;
    }

    curl_easy_setopt(curl, CURLOPT_PORT, (long)def->port);

    if (def->auth) {
        char userpwd[MAX_AUTH_LEN * 2 + 2];
        snprintf(userpwd, sizeof(userpwd), "%s:%s", def->user, def->pass);
        curl_easy_setopt(curl, CURLOPT_USERPWD, userpwd);
        curl_easy_setopt(curl, CURLOPT_HTTPAUTH, CURLAUTH_BASIC);
    }

    struct timespec t_start, t_end;
    clock_gettime(CLOCK_MONOTONIC, &t_start);
    CURLcode res = curl_easy_perform(curl);
    clock_gettime(CLOCK_MONOTONIC, &t_end);
    int up = 0;

    if (res == CURLE_OK) {
        long http_code = 0;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &http_code);
        up = ((int)http_code == (int)def->status_code) ? 1 : 0;
        if (!up)
            fprintf(stderr, "HTTP [%s]: expected status %u, got %ld\n",
                    def->name, def->status_code, http_code);
    } else {
        fprintf(stderr, "HTTP [%s]: %s\n", def->name, curl_easy_strerror(res));
    }

    if (up)
        *rtt_ms_out = (unsigned long)((t_end.tv_sec - t_start.tv_sec) * 1000L +
                             (t_end.tv_nsec - t_start.tv_nsec) / 1000000L);

    curl_easy_cleanup(curl);
    return up;
}

static int run_check(const check_def_t *def, unsigned long *rtt_ms_out)
{
    *rtt_ms_out = 0;
    for (unsigned int attempt = 0; attempt <= def->retries; attempt++) {
        int up;
        if (def->type == CHECK_TCP)
            up = do_tcp_check(def, rtt_ms_out);
        else
            up = do_http_check(def, rtt_ms_out);
        if (up) return 1;

        if (attempt < def->retries && def->interval > 0) {
            struct timespec ts;
            ts.tv_sec  = def->interval / 1000;
            ts.tv_nsec = (long)(def->interval % 1000) * 1000000L;
            nanosleep(&ts, NULL);
        }
    }
    return 0;
}

/* ------------------------------------------------------------------ *
 * Ballot creation                                                     *
 * ------------------------------------------------------------------ */
check_ballot_t *ballot_create(const check_def_t *def, const char *report_url, int num_voters)
{
    check_ballot_t *b = calloc(1, sizeof(check_ballot_t));
    if (!b) return NULL;

    b->results = calloc((size_t)num_voters, sizeof(vote_result_t));
    if (!b->results) { free(b); return NULL; }

    b->def = *def;
    b->report_url = report_url;
    b->num_voters = num_voters;
    b->votes_done = 0;

    if (pthread_mutex_init(&b->lock, NULL) != 0) {
        free(b->results);
        free(b);
        return NULL;
    }

    return b;
}

/* ------------------------------------------------------------------ *
 * Thread-pool entry point (majority vote with per-worker RTT)         *
 * ------------------------------------------------------------------ */
void run_check_vote(void *arg)
{
    vote_task_t *task = (vote_task_t *)arg;
    check_ballot_t *ballot = task->ballot;

    unsigned long rtt_ms = 0;
    int up = run_check(&ballot->def, &rtt_ms);

    unsigned long penalized_rtt = rtt_ms + task->penalty_ms;

    pthread_mutex_lock(&ballot->lock);
    int idx = task->voter_index;
    ballot->results[idx].up = up;
    ballot->results[idx].rtt_ms = penalized_rtt;
    memcpy(ballot->results[idx].country, task->country, COUNTRY_CODE_LEN);
    ballot->votes_done++;
    int done = ballot->votes_done;
    int total = ballot->num_voters;
    pthread_mutex_unlock(&ballot->lock);

    free(task);

    /* Last voter decides and reports */
    if (done == total) {
        int votes_up = 0;
        for (int i = 0; i < total; i++) {
            if (ballot->results[i].up) votes_up++;
        }
        int majority_up = (votes_up > total / 2) ? 1 : 0;

        printf("Check '%s': %d/%d voters said UP -> %s\n", ballot->def.name, votes_up, total, majority_up ? "UP" : "DOWN");

        report_result(ballot->report_url, ballot->def.name, ballot->def.ip, majority_up, ballot->results, total);
        pthread_mutex_destroy(&ballot->lock);

        free(ballot->results);
        free(ballot);
    }
}
