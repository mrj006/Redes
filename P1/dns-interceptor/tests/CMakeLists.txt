include(FetchContent)
FetchContent_Declare(
    googletest
    URL https://github.com/google/googletest/archive/refs/tags/v1.14.0.zip
)
set(gtest_force_shared_crt ON CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(googletest)

add_executable(dns_tests
    test_dns_parser.cpp
    test_dns_builder.cpp
    test_record_selector.cpp
)
target_link_libraries(dns_tests PRIVATE dns_lib GTest::gtest_main)
include(GoogleTest)
gtest_discover_tests(dns_tests)
