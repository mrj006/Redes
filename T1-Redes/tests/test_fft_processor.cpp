#include <catch2/catch_all.hpp>
#include "core/fft_processor.h"
#include <cmath>

TEST_CASE("FFTProcessor detecta tono puro de 440 Hz", "[fft]") {
    const int sample_rate = 44100;
    const int frame_size = 4096;
    FFTProcessor fft(frame_size, sample_rate);

    std::vector<float> pcm(frame_size);
    for (int i = 0; i < frame_size; i++) {
        pcm[i] = std::sin(2.0f * M_PI * 440.0f * i / sample_rate);
    }

    std::vector<float> magnitudes = fft.compute(pcm);

    int expected_bin = static_cast<int>(440.0f * frame_size / sample_rate);
    int peak_bin = 0;
    float peak_val = 0.0f;
    for (int i = 1; i < static_cast<int>(magnitudes.size()); i++) {
        if (magnitudes[i] > peak_val) {
            peak_val = magnitudes[i];
            peak_bin = i;
        }
    }

    REQUIRE(std::abs(peak_bin - expected_bin) <= 2);
}

TEST_CASE("FFTProcessor retorna tamano correcto de salida", "[fft]") {
    FFTProcessor fft(1024, 44100);
    std::vector<float> pcm(1024, 0.0f);
    auto magnitudes = fft.compute(pcm);
    REQUIRE(magnitudes.size() == 513);
}

TEST_CASE("FFTProcessor retorna frecuencias en el rango correcto", "[fft]") {
    const int sample_rate = 44100;
    const int frame_size = 1024;
    FFTProcessor fft(frame_size, sample_rate);
    auto freqs = fft.frequency_bins();
    REQUIRE(freqs.size() == 513);
    REQUIRE(freqs[0] == Approx(0.0f));
    REQUIRE(freqs.back() == Approx(sample_rate / 2.0f).epsilon(0.01f));
}
