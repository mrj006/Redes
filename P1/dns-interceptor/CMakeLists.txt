cmake_minimum_required(VERSION 3.16)
project(dns_interceptor CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(CURL REQUIRED)
find_package(Threads REQUIRED)

# Library with all logic (linked by both main binary and tests)
add_library(dns_lib
    src/dns_parser.cpp
    src/dns_builder.cpp
    src/api_client.cpp
    src/record_selector.cpp
)
target_include_directories(dns_lib PUBLIC src)
target_link_libraries(dns_lib PUBLIC CURL::libcurl)
target_compile_options(dns_lib PRIVATE -Wall -Wextra)

# Main binary
add_executable(dns_interceptor src/main.cpp)
target_link_libraries(dns_interceptor PRIVATE dns_lib Threads::Threads)

# Tests
enable_testing()
add_subdirectory(tests)
