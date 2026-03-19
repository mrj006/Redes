#include <catch2/catch_all.hpp>
#include "core/atm_file.h"
#include <filesystem>
#include <cstring>

TEST_CASE("ATMFile escribe y lee encabezado correctamente", "[atm_file]") {
    ATMHeader header{};
    std::memcpy(header.magic, "AUTRUM", 6);
    header.version = 1;
    header.sample_rate = 44100;
    header.channels = 1;
    header.total_samples = 1024;
    header.fft_frame_count = 10;
    header.fft_frame_size = 512;

    const std::string path = "/tmp/test_autrum.atm";
    ATMFile::write_header(path, header);

    ATMHeader read_back = ATMFile::read_header(path);
    REQUIRE(std::memcmp(read_back.magic, "AUTRUM", 6) == 0);
    REQUIRE(read_back.sample_rate == 44100);
    REQUIRE(read_back.channels == 1);
    REQUIRE(read_back.total_samples == 1024);
    REQUIRE(read_back.fft_frame_count == 10);
    REQUIRE(read_back.fft_frame_size == 512);

    std::filesystem::remove(path);
}

TEST_CASE("ATMFile escribe y lee audio PCM correctamente", "[atm_file]") {
    const std::string path = "/tmp/test_autrum_pcm.atm";
    std::vector<float> pcm = {0.1f, -0.2f, 0.3f, -0.4f};

    ATMHeader header{};
    std::memcpy(header.magic, "AUTRUM", 6);
    header.version = 1;
    header.sample_rate = 44100;
    header.channels = 1;
    header.total_samples = pcm.size();
    header.fft_frame_count = 0;
    header.fft_frame_size = 0;

    ATMFile writer(path, ATMFile::Mode::WRITE);
    writer.write_header(header);
    writer.write_audio(pcm);
    writer.close();

    ATMFile reader(path, ATMFile::Mode::READ);
    ATMHeader h = reader.read_header();
    std::vector<float> pcm_out = reader.read_audio(h.total_samples);
    reader.close();

    REQUIRE(pcm_out.size() == pcm.size());
    for (size_t i = 0; i < pcm.size(); i++) {
        REQUIRE(pcm_out[i] == Approx(pcm[i]).epsilon(0.001f));
    }
    std::filesystem::remove(path);
}

TEST_CASE("ATMFile escribe y lee tramas FFT correctamente", "[atm_file]") {
    const std::string path = "/tmp/test_autrum_fft.atm";
    ATMFFTFrame frame;
    frame.timestamp = 1.5;
    frame.magnitudes = {0.5f, 1.0f, 0.3f, 0.8f};

    ATMHeader header{};
    std::memcpy(header.magic, "AUTRUM", 6);
    header.version = 1;
    header.sample_rate = 44100;
    header.channels = 1;
    header.total_samples = 0;
    header.fft_frame_count = 1;
    header.fft_frame_size = frame.magnitudes.size();

    ATMFile writer(path, ATMFile::Mode::WRITE);
    writer.write_header(header);
    writer.write_fft_frame(frame);
    writer.close();

    ATMFile reader(path, ATMFile::Mode::READ);
    reader.read_header();
    ATMFFTFrame f_out = reader.read_fft_frame(header.fft_frame_size);
    reader.close();

    REQUIRE(f_out.timestamp == Approx(1.5).epsilon(0.001));
    REQUIRE(f_out.magnitudes.size() == 4);
    REQUIRE(f_out.magnitudes[1] == Approx(1.0f).epsilon(0.001f));
    std::filesystem::remove(path);
}
