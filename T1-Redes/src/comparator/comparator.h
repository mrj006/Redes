#pragma once
#include "core/fft_processor.h"
#include "core/atm_file.h"
#include <string>
#include <vector>

struct ComparisonResult {
    float confidence;   // 0.0 - 100.0
    double timestamp;   // segundos dentro del .atm de referencia
};

class Comparator {
public:
    Comparator(int sample_rate, int frame_size);

    void load_reference(const std::string& atm_path);
    bool reference_loaded() const { return reference_loaded_; }
    std::vector<float> get_reference_spectrum() const;
    std::vector<float> compute_fft(const std::vector<float>& pcm);

    ComparisonResult compare(const std::vector<std::vector<float>>& input_frames);

private:
    float compare_harmonics(const std::vector<float>& query_fft,
                             const std::vector<float>& ref_fft);
    float compare_power(const std::vector<float>& query_fft,
                        const std::vector<float>& ref_fft);

    int sample_rate_;
    FFTProcessor fft_;
    std::vector<ATMFFTFrame> ref_fft_frames_;
    bool reference_loaded_ = false;
};
