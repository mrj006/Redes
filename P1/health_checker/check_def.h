#ifndef CHECK_DEF_H
#define CHECK_DEF_H

#define MAX_NAME_LEN 256
#define MAX_IP_LEN 64
#define MAX_URL_LEN 2048
#define MAX_AUTH_LEN 256
#define MAX_RETRIES 20
#define MAX_TIMEOUT 60000    /* 1 minute */
#define MAX_INTERVAL 3600000 /* 1 hour  */
#define DEFAULT_TIMEOUT 5000
#define MAX_WORKERS 64
#define COUNTRY_CODE_LEN 3   /* 2-char ISO 3166-1 alpha-2 + null */

typedef enum {
    CHECK_TCP,
    CHECK_HTTP
} check_type_t;

/* Per-worker identity: country code + RTT penalty */
typedef struct {
    char country[COUNTRY_CODE_LEN];
    unsigned int  penalty_ms;
} worker_config_t;

/* Per-voter result stored in the ballot */
typedef struct {
    char country[COUNTRY_CODE_LEN];
    int  up;
    unsigned long rtt_ms;   /* actual RTT + penalty (0 if not measured) */
} vote_result_t;

typedef struct {
    check_type_t type;

    /* Base TCP fields */
    char name[MAX_NAME_LEN];
    char ip[MAX_IP_LEN];
    unsigned int port;
    unsigned int timeout;
    unsigned int retries;
    unsigned int interval;

    /* HTTP fields */
    char url[MAX_URL_LEN];
    unsigned int status_code;
    int  auth;
    char user[MAX_AUTH_LEN];
    char pass[MAX_AUTH_LEN];
} check_def_t;

#endif /* CHECK_DEF_H */
