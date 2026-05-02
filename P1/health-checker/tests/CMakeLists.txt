include(FetchContent)
FetchContent_Declare(
    unity
    GIT_REPOSITORY https://github.com/ThrowTheSwitch/Unity.git
    GIT_TAG        v2.5.2
)
FetchContent_MakeAvailable(unity)

add_executable(checker_tests
    test_tcp_checker.c
    test_http_checker.c
)
target_include_directories(checker_tests PRIVATE ${unity_SOURCE_DIR}/src ../src)
target_link_libraries(checker_tests PRIVATE checker_lib unity)
add_test(NAME checker_tests COMMAND checker_tests)
