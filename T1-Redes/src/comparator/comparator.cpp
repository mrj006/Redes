#include "comparator/comparator.h"
#include <algorithm>
#include <cmath>
#include <numeric>
#include <stdexcept>

Comparator::Comparator(int sample_rate, int frame_size)
    : sample_rate_(sample_rate), fft_(frame_size, sample_rate) {}

void Comparator::load_reference(const std::string& atm_path) {
    ATMFile reader(atm_path, ATMFile::Mode::READ);
    ATMHeader header = reader.read_header();
    reader.read_audio(header.total_samples);
    ref_fft_frames_.clear();
    for (uint64_t i = 0; i < header.fft_frame_count; i++) {
        ref_fft_frames_.push_back(reader.read_fft_frame(header.fft_frame_size));
    }
    reader.close();
    reference_loaded_ = true;
}

std::vector<float> Comparator::get_reference_spectrum() const {
    if (ref_fft_frames_.empty()) return {};
    return ref_fft_frames_[0].magnitudes;
}

std::vector<float> Comparator::compute_fft(const std::vector<float>& pcm) {
    return fft_.compute(pcm);
}

float Comparator::compare_harmonics(const std::vector<float>& query_fft,
                                     const std::vector<float>& ref_fft) {
    auto top_bins = [](const std::vector<float>& spectrum, int n) {
        std::vector<int> bins(spectrum.size());
        std::iota(bins.begin(), bins.end(), 0);
        std::partial_sort(bins.begin(), bins.begin() + n, bins.end(),
            [&spectrum](int a, int b){ return spectrum[a] > spectrum[b]; });
        bins.resize(n);
        return bins;
    };

    auto q_bins = top_bins(query_fft, 5);
    auto r_bins = top_bins(ref_fft, 5);

    int matches = 0;
    for (int qb : q_bins) {
        for (int rb : r_bins) {
            if (std::abs(qb - rb) <= 2) { matches++; break; }
        }
    }
    return static_cast<float>(matches) / 5.0f * 100.0f;
}

float Comparator::compare_power(const std::vector<float>& query_fft,
                                  const std::vector<float>& ref_fft) {
    float q_power = 0.0f, r_power = 0.0f;
    for (float v : query_fft) q_power += v * v;
    for (float v : ref_fft)   r_power += v * v;

    if (r_power == 0.0f) return 0.0f;
    float ratio = std::min(q_power, r_power) / std::max(q_power, r_power);
    return ratio * 100.0f;
}

ComparisonResult Comparator::compare(const std::vector<std::vector<float>>& input_frames) {
    if (!reference_loaded_) throw std::runtime_error("Referencia no cargada");

    std::vector<std::vector<float>> input_fft;
    for (const auto& pcm : input_frames) {
        input_fft.push_back(fft_.compute(pcm));
    }

    ComparisonResult best{0.0f, 0.0};
    float best_score = -1.0f;

    for (size_t ref_i = 0; ref_i < ref_fft_frames_.size(); ref_i++) {
        float total_score = 0.0f;

        for (size_t in_i = 0; in_i < input_fft.size(); in_i++) {
            size_t ri = std::min(ref_i + in_i, ref_fft_frames_.size() - 1);
            float harmonics = compare_harmonics(input_fft[in_i], ref_fft_frames_[ri].magnitudes);
            float power = compare_power(input_fft[in_i], ref_fft_frames_[ri].magnitudes);
            total_score += 0.6f * harmonics + 0.4f * power;
        }

        float avg_score = total_score / static_cast<float>(input_fft.size());
        if (avg_score > best_score) {
            best_score = avg_score;
            best.confidence = avg_score;
            best.timestamp = ref_fft_frames_[ref_i].timestamp;
        }
    }
    return best;
}
