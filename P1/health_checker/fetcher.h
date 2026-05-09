#ifndef FETCHER_H
#define FETCHER_H

#include "check_def.h"

/*
 * Fetch health check definitions from the API.
 * type selects the parser: CHECK_TCP parses TCPHealthCheck fields,
 *                          CHECK_HTTP parses HTTPHealthCheck fields.
 * On success: *out_defs points to a calloc'd array of *out_count items;
 *             caller must free(*out_defs).
 * Returns 0 on success, 1 on any error (curl or JSON).
 */
int fetch_definitions(const char *url, check_type_t type,
                      check_def_t **out_defs, int *out_count);

#endif /* FETCHER_H */
