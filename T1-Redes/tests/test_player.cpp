#include <catch2/catch_all.hpp>
#include "player/player.h"
#include "core/atm_file.h"
#include <filesystem>
#include <cstring>

static std::string create_test_atm() {
    const std::string path = "/tmp/test_player.atm";
    std::vector<float> audio(44100, 0.1f);
    std::vector<ATMFFTFrame> fft_frames;

    for (int i = 0; i < 10; i++) {
        ATMFFTFrame f;
        f.timestamp = i * 0.1;
        f.magnitudes.assign(2049, 0.0f);
        fft_frames.push_back(f);
    }

    ATMHeader header{};
    std::memcpy(header.magic, "AUTRUM", 6);
    header.version = 1;
    header.sample_rate = 44100;
    header.channels = 1;
    header.total_samples = audio.size();
    header.fft_frame_count = fft_frames.size();
    header.fft_frame_size = 2049;

    ATMFile writer(path, ATMFile::Mode::WRITE);
    writer.write_header(header);
    writer.write_audio(audio);
    for (auto& f : fft_frames) writer.write_fft_frame(f);
    writer.close();
    return path;
}

TEST_CASE("Player carga archivo .atm correctamente", "[player]") {
    auto path = create_test_atm();
    Player player;
    player.load(path);
    REQUIRE(player.duration() == Approx(1.0).epsilon(0.01));
    REQUIRE(player.state() == PlayerState::LOADED);
    std::filesystem::remove(path);
}

TEST_CASE("Player busca timestamp correctamente", "[player]") {
    auto path = create_test_atm();
    Player player;
    player.load(path);
    player.seek(0.5);
    REQUIRE(player.current_timestamp() == Approx(0.5).epsilon(0.01));
    std::filesystem::remove(path);
}

TEST_CASE("Player controla estados correctamente", "[player]") {
    auto path = create_test_atm();
    Player player;
    player.load(path);
    REQUIRE(player.state() == PlayerState::LOADED);
    player.play();
    REQUIRE(player.state() == PlayerState::PLAYING);
    player.pause();
    REQUIRE(player.state() == PlayerState::PAUSED);
    player.stop();
    REQUIRE(player.state() == PlayerState::LOADED);
    std::filesystem::remove(path);
}
