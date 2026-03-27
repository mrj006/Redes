#include "core/atm_file.h"
#include <stdexcept>

ATMFile::ATMFile(const std::string& path, Mode mode) {
    file_ = std::fopen(path.c_str(), mode == Mode::WRITE ? "wb" : "rb");
    if (!file_) {
        throw std::runtime_error("No se pudo abrir archivo: " + path);
    }
}

ATMFile::~ATMFile() { close(); }

void ATMFile::write_header(const ATMHeader& header) {
    std::fwrite(&header, sizeof(ATMHeader), 1, file_);
}

void ATMFile::write_audio(const std::vector<float>& samples) {
    std::fwrite(samples.data(), sizeof(float), samples.size(), file_);
}

void ATMFile::write_fft_frame(const ATMFFTFrame& frame) {
    std::fwrite(&frame.timestamp, sizeof(double), 1, file_);
    std::fwrite(frame.magnitudes.data(), sizeof(float), frame.magnitudes.size(), file_);
}

ATMHeader ATMFile::read_header() {
    ATMHeader h{};
    std::fread(&h, sizeof(ATMHeader), 1, file_);
    return h;
}

std::vector<float> ATMFile::read_audio(uint64_t sample_count) {
    std::vector<float> samples(sample_count);
    std::fread(samples.data(), sizeof(float), sample_count, file_);
    return samples;
}

ATMFFTFrame ATMFile::read_fft_frame(uint32_t fft_size) {
    ATMFFTFrame frame;
    std::fread(&frame.timestamp, sizeof(double), 1, file_);
    frame.magnitudes.resize(fft_size);
    std::fread(frame.magnitudes.data(), sizeof(float), fft_size, file_);
    return frame;
}

void ATMFile::close() {
    if (file_) {
        std::fclose(file_);
        file_ = nullptr;
    }
}

ATMHeader ATMFile::read_header(const std::string& path) {
    ATMFile f(path, Mode::READ);
    return f.read_header();
}

void ATMFile::write_header(const std::string& path, const ATMHeader& header) {
    ATMFile f(path, Mode::WRITE);
    f.write_header(header);
}
