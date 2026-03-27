#include "core/wav_reader.h"
#include <sndfile.h>
#include <stdexcept>

WavData WavReader::read(const std::string& path) {
    SF_INFO info{};
    SNDFILE* file = sf_open(path.c_str(), SFM_READ, &info);
    if (!file) {
        throw std::runtime_error("No se pudo abrir WAV: " + path);
    }
    WavData data;
    data.sample_rate = info.samplerate;
    data.channels    = info.channels;
    data.samples.resize(static_cast<size_t>(info.frames) * info.channels);
    sf_readf_float(file, data.samples.data(), info.frames);
    sf_close(file);
    return data;
}
