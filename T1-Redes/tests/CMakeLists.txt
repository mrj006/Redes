list(APPEND CMAKE_MODULE_PATH ${catch2_SOURCE_DIR}/extras)

add_executable(autrum_tests
  main_test.cpp
  test_atm_file.cpp
  test_fft_processor.cpp
  test_analyzer.cpp
  test_player.cpp
  test_comparator.cpp
)
target_link_libraries(autrum_tests
  PRIVATE autrum_lib
  PRIVATE Catch2::Catch2WithMain
)
include(Catch)
catch_discover_tests(autrum_tests)
