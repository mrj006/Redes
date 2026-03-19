#pragma once
#include <vector>
#include <fftw3.h>

class FFTProcessor {
public:
    FFTProcessor(int frame_size, int sample_rate);
    ~FFTProcessor();

    // Recibe frame_size muestras PCM, retorna frame_size/2+1 magnitudes
    std::vector<float> compute(const std::vector<float>& pcm);

    // Frecuencia central de cada bin en Hz
    std::vector<float> frequency_bins() const;

    int frame_size() const { return frame_size_; }
    int output_size() const { return frame_size_ / 2 + 1; }

private:
    int frame_size_;
    int sample_rate_;
    float* input_;
    fftwf_complex* output_;
    fftwf_plan plan_;
};
