#ifndef REPORTER_H
#define REPORTER_H

#include "check_def.h"

/*
 * POST check result with full voter results matrix to report_url.
 * JSON format:
 * {
 *   "name": "<name>",
 *   "ip": "<ip>",
 *   "up": true|false,
 *   "results": [
 *     {"country": "US", "up": true, "rtt_ms": 130},
 *     {"country": "CA", "up": false, "rtt_ms": -1},
 *     ...
 *   ]
 * }
 * On failure, logs to stderr and returns; never exits.
 */
void report_result(const char *report_url, const char *name, const char *ip,
                   int up, const vote_result_t *results, int num_results);

#endif /* REPORTER_H */
