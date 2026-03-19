#include <catch2/catch_all.hpp>
#include "analyzer/analyzer.h"
#include <filesystem>

TEST_CASE("Analyzer procesa buffer PCM y genera trama FFT", "[analyzer]") {
    Analyzer analyzer(44100, 4096);
    std::vector<float> pcm(4096, 0.1f);

    AnalyzerFrame frame = analyzer.process_pcm(pcm, 0.0);
    REQUIRE(frame.time_domain.size() == 4096);
    REQUIRE(frame.fft.size() == 2049);
    REQUIRE(frame.timestamp == Approx(0.0).epsilon(0.001));
}

TEST_CASE("Analyzer guarda archivo .atm correctamente", "[analyzer]") {
    Analyzer analyzer(44100, 1024);
    const std::string path = "/tmp/test_save.atm";

    analyzer.start();
    std::vector<float> pcm(1024, 0.5f);
    analyzer.process_pcm(pcm, 0.0);
    analyzer.finish(path);

    REQUIRE(std::filesystem::exists(path));
    std::filesystem::remove(path);
}

TEST_CASE("Analyzer controla estado correctamente", "[analyzer]") {
    Analyzer analyzer(44100, 1024);
    REQUIRE(analyzer.state() == AnalyzerState::IDLE);

    analyzer.start();
    REQUIRE(analyzer.state() == AnalyzerState::RECORDING);

    analyzer.stop();
    REQUIRE(analyzer.state() == AnalyzerState::PAUSED);

    analyzer.continue_recording();
    REQUIRE(analyzer.state() == AnalyzerState::RECORDING);
}
