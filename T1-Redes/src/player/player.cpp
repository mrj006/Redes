#include "player/player.h"
#include <algorithm>
#include <chrono>
#include <stdexcept>
#include <thread>

Player::Player() = default;

Player::~Player() {
    stop();
}

void Player::load(const std::string& atm_path) {
    ATMFile reader(atm_path, ATMFile::Mode::READ);
    header_ = reader.read_header();
    audio_ = reader.read_audio(header_.total_samples);
    fft_frames_.clear();
    for (uint64_t i = 0; i < header_.fft_frame_count; i++) {
        fft_frames_.push_back(reader.read_fft_frame(header_.fft_frame_size));
    }
    reader.close();
    duration_ = static_cast<double>(header_.total_samples) / header_.sample_rate;
    current_ts_ = 0.0;
    state_ = PlayerState::LOADED;
}

void Player::play() {
    if (state_ != PlayerState::LOADED && state_ != PlayerState::PAUSED) return;
    running_ = true;
    state_ = PlayerState::PLAYING;
    playback_thread_ = std::thread([this]{ playback_loop(); });
}

void Player::pause() {
    running_ = false;
    if (playback_thread_.joinable()) playback_thread_.join();
    state_ = PlayerState::PAUSED;
}

void Player::resume() {
    play();
}

void Player::stop() {
    running_ = false;
    if (playback_thread_.joinable()) playback_thread_.join();
    current_ts_ = 0.0;
    state_ = (header_.total_samples > 0) ? PlayerState::LOADED : PlayerState::IDLE;
}

void Player::seek(double timestamp) {
    current_ts_ = std::max(0.0, std::min(timestamp, duration_));
    seek_requested_ = true;
}

void Player::set_frame_callback(std::function<void(const PlayerFrame&)> cb) {
    frame_cb_ = std::move(cb);
}

void Player::playback_loop() {
    const int chunk_size = 1024;
    const double chunk_duration = static_cast<double>(chunk_size) / header_.sample_rate;

    while (running_) {
        double ts = current_ts_.load();
        if (ts >= duration_) {
            state_ = PlayerState::LOADED;
            break;
        }

        uint64_t start_sample = static_cast<uint64_t>(ts * header_.sample_rate);
        uint64_t end_sample = std::min(start_sample + static_cast<uint64_t>(chunk_size),
                                       static_cast<uint64_t>(audio_.size()));

        PlayerFrame frame;
        frame.pcm = std::vector<float>(audio_.begin() + start_sample,
                                       audio_.begin() + end_sample);
        frame.time_domain = frame.pcm;
        frame.timestamp = ts;

        for (const auto& fft_frame : fft_frames_) {
            if (fft_frame.timestamp >= ts) {
                frame.fft = fft_frame.magnitudes;
                break;
            }
        }

        if (frame_cb_) frame_cb_(frame);

        if (!seek_requested_.load()) {
            current_ts_ = ts + chunk_duration;
        }
        seek_requested_ = false;

        std::this_thread::sleep_for(
            std::chrono::milliseconds(static_cast<int>(chunk_duration * 1000)));
    }
}
