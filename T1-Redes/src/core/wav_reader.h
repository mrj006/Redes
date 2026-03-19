#pragma once
#include <string>
#include <vector>

struct WavData {
    std::vector<float> samples;
    int sample_rate;
    int channels;
};

class WavReader {
public:
    static WavData read(const std::string& path);
};
