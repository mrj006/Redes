#pragma once
#include <cstdint>
#include <string>
#include <vector>

#pragma pack(push, 1)
struct ATMHeader {
    char magic[6];
    uint8_t version;
    uint32_t sample_rate;
    uint8_t channels;
    uint64_t total_samples;
    uint64_t fft_frame_count;
    uint32_t fft_frame_size;
};
#pragma pack(pop)

struct ATMFFTFrame {
    double timestamp;
    std::vector<float> magnitudes;
};

class ATMFile {
public:
    enum class Mode { READ, WRITE };

    ATMFile(const std::string& path, Mode mode);
    ~ATMFile();

    void write_header(const ATMHeader& header);
    void write_audio(const std::vector<float>& samples);
    void write_fft_frame(const ATMFFTFrame& frame);

    ATMHeader read_header();
    std::vector<float> read_audio(uint64_t sample_count);
    ATMFFTFrame read_fft_frame(uint32_t fft_size);

    void close();

    static ATMHeader read_header(const std::string& path);
    static void write_header(const std::string& path, const ATMHeader& header);

private:
    FILE* file_ = nullptr;
};
