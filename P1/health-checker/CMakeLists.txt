cmake_minimum_required(VERSION 3.16)
project(health_checker C)
set(CMAKE_C_STANDARD 11)

find_package(CURL REQUIRED)

add_library(checker_lib
    src/tcp_checker.c
    src/http_checker.c
    src/api_client.c
)
target_include_directories(checker_lib PUBLIC src)
target_link_libraries(checker_lib PUBLIC CURL::libcurl)
target_compile_options(checker_lib PRIVATE -Wall -Wextra)

add_executable(health_checker src/main.c)
target_link_libraries(health_checker PRIVATE checker_lib)

enable_testing()
add_subdirectory(tests)
