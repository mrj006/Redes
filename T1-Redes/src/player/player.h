#pragma once
#include "core/atm_file.h"
#include <atomic>
#include <functional>
#include <string>
#include <thread>
#include <vector>

enum class PlayerState { IDLE, LOADED, PLAYING, PAUSED };

struct PlayerFrame {
    std::vector<float> pcm;
    std::vector<float> time_domain;
    std::vector<float> fft;
    double timestamp;
};

class Player {
public:
    Player();
    ~Player();

    void load(const std::string& atm_path);
    void play();
    void pause();
    void resume();
    void stop();
    void seek(double timestamp);

    double duration() const { return duration_; }
    double current_timestamp() const { return current_ts_.load(); }
    PlayerState state() const { return state_; }

    void set_frame_callback(std::function<void(const PlayerFrame&)> cb);

private:
    void playback_loop();

    ATMHeader header_{};
    std::vector<float> audio_;
    std::vector<ATMFFTFrame> fft_frames_;

    double duration_ = 0.0;
    std::atomic<double> current_ts_{0.0};
    std::atomic<bool> running_{false};
    std::atomic<bool> seek_requested_{false};
    PlayerState state_ = PlayerState::IDLE;

    std::thread playback_thread_;
    std::function<void(const PlayerFrame&)> frame_cb_;
};
