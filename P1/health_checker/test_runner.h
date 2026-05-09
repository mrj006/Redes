#ifndef TEST_RUNNER_H
#define TEST_RUNNER_H

#include <stdio.h>

static int tests_passed = 0;
static int tests_failed = 0;

#define TEST_ASSERT(cond, msg) \
    do { \
        if (!(cond)) { \
            fprintf(stderr, "  ASSERT: %s\n", (msg)); \
            return 1; \
        } \
    } while (0)

#define RUN_TEST(fn) \
    do { \
        int _r = (fn)(); \
        if (_r == 0) { \
            printf("[PASS] " #fn "\n"); \
            tests_passed++; \
        } else { \
            printf("[FAIL] " #fn "\n"); \
            tests_failed++; \
        } \
    } while (0)

#define TEST_RESULTS() \
    do { \
        printf("\nResultados: %d pasaron, %d fallaron\n", tests_passed, tests_failed); \
        return (tests_failed > 0) ? 1 : 0; \
    } while (0)

#endif /* TEST_RUNNER_H */
