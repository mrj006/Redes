#pragma once
#include <crow.h>
#include <functional>
#include <mutex>
#include <string>
#include <vector>

using PcmCallback = std::function<void(const std::vector<float>&)>;

class WebServer {
public:
    explicit WebServer(int port = 8080);

    void set_analyzer_pcm_callback(PcmCallback cb);
    void set_comparator_pcm_callback(PcmCallback cb);

    void send_analyzer_frame(const std::string& json);
    void send_player_frame(const std::string& json);
    void send_comparator_result(const std::string& json);

    void start();
    void stop();

    // Callbacks del Analizador (asignados desde main.cpp)
    std::function<void()> on_analyze_start_;
    std::function<void()> on_analyze_stop_;
    std::function<void()> on_analyze_continue_;
    std::function<std::string()> on_analyze_finish_;
    std::function<void(const std::string&)> on_analyze_upload_;

    // Callbacks del Reproductor
    std::function<void(const std::string&)> on_player_load_;
    std::function<void()> on_player_play_;
    std::function<void()> on_player_pause_;
    std::function<void()> on_player_resume_;
    std::function<void()> on_player_stop_;
    std::function<void(double)> on_player_seek_;

    // Callbacks del Comparador
    std::function<void(const std::string&)> on_comparator_load_;
    std::function<void()> on_comparator_start_;
    std::function<void()> on_comparator_play_from_match_;
    std::function<std::string()> on_comparator_result_;

private:
    void setup_routes();

    crow::SimpleApp app_;
    int port_;
    PcmCallback analyzer_pcm_cb_;
    PcmCallback comparator_pcm_cb_;

    std::mutex ws_mutex_;
    crow::websocket::connection* analyzer_ws_ = nullptr;
    crow::websocket::connection* player_ws_ = nullptr;
    crow::websocket::connection* comparator_ws_ = nullptr;
    std::string last_atm_path_;
};
