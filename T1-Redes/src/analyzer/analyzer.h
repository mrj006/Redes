#pragma once
#include "core/fft_processor.h"
#include "core/atm_file.h"
#include <vector>
#include <string>

enum class AnalyzerState { IDLE, RECORDING, PAUSED };

struct AnalyzerFrame {
    std::vector<float> time_domain;
    std::vector<float> fft;
    double timestamp;
};

class Analyzer {
public:
    Analyzer(int sample_rate, int frame_size);

    void start();
    void stop();
    void continue_recording();
    AnalyzerFrame process_pcm(const std::vector<float>& pcm, double timestamp);
    void finish(const std::string& output_path);

    AnalyzerState state() const { return state_; }

private:
    int sample_rate_;
    FFTProcessor fft_;
    AnalyzerState state_ = AnalyzerState::IDLE;

    std::vector<float> accumulated_audio_;
    std::vector<ATMFFTFrame> accumulated_fft_;
};
