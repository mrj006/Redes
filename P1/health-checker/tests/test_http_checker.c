#include "unity.h"
#include "http_checker.h"

void setUp(void) {}
void tearDown(void) {}

void test_http_succeeds_for_google(void) {
    /* google.com devuelve 301 (redirect a www) o 200 */
    int codes[] = {200, 301, 302};
    CheckResult r = http_check("http://google.com", "/", 5000, codes, 3, NULL);
    TEST_ASSERT_TRUE(r.reachable);
    TEST_ASSERT_GREATER_THAN(0, r.latency_ms);
}

void test_http_fails_for_wrong_expected_code(void) {
    /* Codigo 999 nunca es retornado por google.com */
    int codes[] = {999};
    CheckResult r = http_check("http://google.com", "/", 5000, codes, 1, NULL);
    TEST_ASSERT_FALSE(r.reachable);
}

void test_http_fails_on_unreachable_host(void) {
    int codes[] = {200};
    CheckResult r = http_check("http://192.0.2.1", "/", 1000, codes, 1, NULL);
    TEST_ASSERT_FALSE(r.reachable);
}

int main(void) {
    UNITY_BEGIN();
    RUN_TEST(test_http_succeeds_for_google);
    RUN_TEST(test_http_fails_for_wrong_expected_code);
    RUN_TEST(test_http_fails_on_unreachable_host);
    return UNITY_END();
}
