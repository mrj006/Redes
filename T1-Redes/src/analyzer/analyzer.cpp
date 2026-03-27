#include "analyzer/analyzer.h"
#include <cstring>

Analyzer::Analyzer(int sample_rate, int frame_size)
    : sample_rate_(sample_rate), fft_(frame_size, sample_rate) {}

void Analyzer::start() {
    accumulated_audio_.clear();
    accumulated_fft_.clear();
    state_ = AnalyzerState::RECORDING;
}

void Analyzer::stop() {
    state_ = AnalyzerState::PAUSED;
}

void Analyzer::continue_recording() {
    state_ = AnalyzerState::RECORDING;
}

AnalyzerFrame Analyzer::process_pcm(const std::vector<float>& pcm, double timestamp) {
    auto magnitudes = fft_.compute(pcm);

    if (state_ == AnalyzerState::RECORDING) {
        accumulated_audio_.insert(accumulated_audio_.end(), pcm.begin(), pcm.end());
        ATMFFTFrame fft_frame;
        fft_frame.timestamp = timestamp;
        fft_frame.magnitudes = magnitudes;
        accumulated_fft_.push_back(fft_frame);
    }

    AnalyzerFrame frame;
    frame.time_domain = pcm;
    frame.fft = magnitudes;
    frame.timestamp = timestamp;
    return frame;
}

void Analyzer::finish(const std::string& output_path) {
    ATMHeader header{};
    std::memcpy(header.magic, "AUTRUM", 6);
    header.version = 1;
    header.sample_rate = sample_rate_;
    header.channels = 1;
    header.total_samples = accumulated_audio_.size();
    header.fft_frame_count = accumulated_fft_.size();
    header.fft_frame_size = accumulated_fft_.empty() ? 0 : accumulated_fft_[0].magnitudes.size();

    ATMFile writer(output_path, ATMFile::Mode::WRITE);
    writer.write_header(header);
    writer.write_audio(accumulated_audio_);
    for (const auto& fft_frame : accumulated_fft_) {
        writer.write_fft_frame(fft_frame);
    }
    writer.close();
    state_ = AnalyzerState::IDLE;
}
