#include "unity.h"
#include "tcp_checker.h"

void setUp(void) {}
void tearDown(void) {}

void test_tcp_connects_to_google_dns(void) {
    /* 8.8.8.8:53 debe estar alcanzable desde el builder de Docker */
    CheckResult r = tcp_check("8.8.8.8", 53, 3000);
    TEST_ASSERT_TRUE(r.reachable);
    TEST_ASSERT_GREATER_THAN(0, r.latency_ms);
}

void test_tcp_fails_on_closed_port(void) {
    /* Puerto 19999 en localhost no debe estar abierto */
    CheckResult r = tcp_check("127.0.0.1", 19999, 1000);
    TEST_ASSERT_FALSE(r.reachable);
}

void test_tcp_reports_negative_latency_on_failure(void) {
    CheckResult r = tcp_check("127.0.0.1", 19998, 500);
    TEST_ASSERT_FALSE(r.reachable);
    TEST_ASSERT_EQUAL(-1, r.latency_ms);
}

int main(void) {
    UNITY_BEGIN();
    RUN_TEST(test_tcp_connects_to_google_dns);
    RUN_TEST(test_tcp_fails_on_closed_port);
    RUN_TEST(test_tcp_reports_negative_latency_on_failure);
    return UNITY_END();
}
