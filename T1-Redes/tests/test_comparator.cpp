#include <catch2/catch_all.hpp>
#include "comparator/comparator.h"
#include "core/atm_file.h"
#include <filesystem>
#include <cstring>
#include <cmath>

static std::string create_reference_atm(float freq_hz) {
    const std::string path = "/tmp/test_ref.atm";
    const int sample_rate = 44100;
    const int frame_size = 4096;
    const int num_frames = 10;

    std::vector<float> audio;
    std::vector<ATMFFTFrame> fft_frames;

    for (int f = 0; f < num_frames; f++) {
        std::vector<float> pcm(frame_size);
        for (int i = 0; i < frame_size; i++) {
            int n = f * frame_size + i;
            pcm[i] = std::sin(2.0f * M_PI * freq_hz * n / sample_rate);
        }
        audio.insert(audio.end(), pcm.begin(), pcm.end());

        ATMFFTFrame fft_frame;
        fft_frame.timestamp = static_cast<double>(f * frame_size) / sample_rate;
        fft_frame.magnitudes.assign(frame_size / 2 + 1, 0.0f);
        int bin = static_cast<int>(freq_hz * frame_size / sample_rate);
        fft_frame.magnitudes[bin] = 1.0f;
        fft_frames.push_back(fft_frame);
    }

    ATMHeader header{};
    std::memcpy(header.magic, "AUTRUM", 6);
    header.version = 1;
    header.sample_rate = sample_rate;
    header.channels = 1;
    header.total_samples = audio.size();
    header.fft_frame_count = fft_frames.size();
    header.fft_frame_size = frame_size / 2 + 1;

    ATMFile writer(path, ATMFile::Mode::WRITE);
    writer.write_header(header);
    writer.write_audio(audio);
    for (auto& fr : fft_frames) writer.write_fft_frame(fr);
    writer.close();
    return path;
}

TEST_CASE("Comparator carga referencia .atm", "[comparator]") {
    auto path = create_reference_atm(440.0f);
    Comparator comp(44100, 4096);
    comp.load_reference(path);
    REQUIRE(comp.reference_loaded());
    std::filesystem::remove(path);
}

TEST_CASE("Comparator encuentra coincidencia en tono identico", "[comparator]") {
    const int sample_rate = 44100;
    const int frame_size = 4096;
    auto path = create_reference_atm(440.0f);

    Comparator comp(sample_rate, frame_size);
    comp.load_reference(path);

    std::vector<std::vector<float>> input_frames;
    for (int f = 0; f < 3; f++) {
        std::vector<float> pcm(frame_size);
        for (int i = 0; i < frame_size; i++) {
            pcm[i] = std::sin(2.0f * M_PI * 440.0f * (f * frame_size + i) / sample_rate);
        }
        input_frames.push_back(pcm);
    }

    ComparisonResult result = comp.compare(input_frames);
    REQUIRE(result.confidence > 50.0f);
    REQUIRE(result.timestamp >= 0.0);

    std::filesystem::remove(path);
}
