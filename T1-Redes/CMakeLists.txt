cmake_minimum_required(VERSION 3.20)
project(autrum VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Dependencias del sistema
find_package(PkgConfig REQUIRED)
pkg_check_modules(FFTW3 REQUIRED fftw3f)
pkg_check_modules(SNDFILE REQUIRED sndfile)

# Crow (HTTP + WebSocket) — tarball local para evitar dependencia de red en Docker
include(FetchContent)
FetchContent_Declare(
  crow
  URL ${CMAKE_SOURCE_DIR}/vendor/crow-v1.2.0.tar.gz
)
FetchContent_MakeAvailable(crow)

# Catch2 (tests) — tarball local
FetchContent_Declare(
  Catch2
  URL ${CMAKE_SOURCE_DIR}/vendor/catch2-v3.5.2.tar.gz
)
FetchContent_MakeAvailable(Catch2)

# Archivos fuente del backend
set(AUTRUM_SOURCES
  src/core/fft_processor.cpp
  src/core/atm_file.cpp
  src/core/wav_reader.cpp
  src/analyzer/analyzer.cpp
  src/player/player.cpp
  src/comparator/comparator.cpp
  src/server/web_server.cpp
)

# Libreria compartida (usada por ejecutable principal y tests)
add_library(autrum_lib STATIC ${AUTRUM_SOURCES})
target_include_directories(autrum_lib PUBLIC src)
target_link_libraries(autrum_lib
  PUBLIC Crow::Crow
  PUBLIC ${FFTW3_LIBRARIES}
  PUBLIC ${SNDFILE_LIBRARIES}
)
target_include_directories(autrum_lib PUBLIC
  ${FFTW3_INCLUDE_DIRS}
  ${SNDFILE_INCLUDE_DIRS}
)

# Ejecutable principal
add_executable(autrum src/main.cpp)
target_link_libraries(autrum PRIVATE autrum_lib)

# Tests
enable_testing()
add_subdirectory(tests)
