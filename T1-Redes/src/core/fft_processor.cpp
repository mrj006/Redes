#include "core/fft_processor.h"
#include <cmath>
#include <stdexcept>

FFTProcessor::FFTProcessor(int frame_size, int sample_rate)
    : frame_size_(frame_size), sample_rate_(sample_rate) {
    input_ = fftwf_alloc_real(frame_size);
    output_ = fftwf_alloc_complex(frame_size / 2 + 1);
    plan_ = fftwf_plan_dft_r2c_1d(frame_size, input_, output_, FFTW_MEASURE);
    if (!plan_) {
        throw std::runtime_error("No se pudo crear plan FFTW");
    }
}

FFTProcessor::~FFTProcessor() {
    fftwf_destroy_plan(plan_);
    fftwf_free(input_);
    fftwf_free(output_);
}

std::vector<float> FFTProcessor::compute(const std::vector<float>& pcm) {
    if (static_cast<int>(pcm.size()) != frame_size_) {
        throw std::invalid_argument("Tamano de PCM no coincide con frame_size");
    }
    for (int i = 0; i < frame_size_; i++) {
        input_[i] = pcm[i];
    }
    fftwf_execute(plan_);

    int out_size = frame_size_ / 2 + 1;
    std::vector<float> magnitudes(out_size);
    for (int i = 0; i < out_size; i++) {
        float re = output_[i][0];
        float im = output_[i][1];
        magnitudes[i] = std::sqrt(re * re + im * im) / frame_size_;
    }
    return magnitudes;
}

std::vector<float> FFTProcessor::frequency_bins() const {
    int out_size = frame_size_ / 2 + 1;
    std::vector<float> freqs(out_size);
    for (int i = 0; i < out_size; i++) {
        freqs[i] = static_cast<float>(i) * sample_rate_ / frame_size_;
    }
    return freqs;
}
