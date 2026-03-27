#include "server/web_server.h"
#include <cstring>
#include <fstream>
#include <sstream>

WebServer::WebServer(int port) : port_(port) {
    setup_routes();
}

void WebServer::set_analyzer_pcm_callback(PcmCallback cb) {
    analyzer_pcm_cb_ = std::move(cb);
}

void WebServer::set_comparator_pcm_callback(PcmCallback cb) {
    comparator_pcm_cb_ = std::move(cb);
}

void WebServer::send_analyzer_frame(const std::string& json) {
    std::lock_guard<std::mutex> lock(ws_mutex_);
    if (analyzer_ws_) analyzer_ws_->send_text(json);
}

void WebServer::send_player_frame(const std::string& json) {
    std::lock_guard<std::mutex> lock(ws_mutex_);
    if (player_ws_) player_ws_->send_text(json);
}

void WebServer::send_comparator_result(const std::string& json) {
    std::lock_guard<std::mutex> lock(ws_mutex_);
    if (comparator_ws_) comparator_ws_->send_text(json);
}

void WebServer::setup_routes() {
    // Archivos estaticos del frontend
    CROW_ROUTE(app_, "/")([]{
        std::ifstream f("frontend/index.html");
        if (!f) return crow::response(404);
        std::stringstream ss;
        ss << f.rdbuf();
        crow::response res(ss.str());
        res.add_header("Content-Type", "text/html");
        return res;
    });

    CROW_ROUTE(app_, "/app.js")([]{
        std::ifstream f("frontend/app.js");
        if (!f) return crow::response(404);
        std::stringstream ss;
        ss << f.rdbuf();
        crow::response res(ss.str());
        res.add_header("Content-Type", "application/javascript");
        return res;
    });

    CROW_ROUTE(app_, "/style.css")([]{
        std::ifstream f("frontend/style.css");
        if (!f) return crow::response(404);
        std::stringstream ss;
        ss << f.rdbuf();
        crow::response res(ss.str());
        res.add_header("Content-Type", "text/css");
        return res;
    });

    CROW_ROUTE(app_, "/mic-processor.js")([]{
        std::ifstream f("frontend/mic-processor.js");
        if (!f) return crow::response(404);
        std::stringstream ss;
        ss << f.rdbuf();
        crow::response res(ss.str());
        res.add_header("Content-Type", "application/javascript");
        return res;
    });

    // Endpoints del Analizador
    CROW_ROUTE(app_, "/analyze/start").methods("POST"_method)
    ([this](){
        if (on_analyze_start_) on_analyze_start_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/analyze/stop").methods("POST"_method)
    ([this](){
        if (on_analyze_stop_) on_analyze_stop_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/analyze/continue").methods("POST"_method)
    ([this](){
        if (on_analyze_continue_) on_analyze_continue_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/analyze/finish").methods("POST"_method)
    ([this](){
        if (on_analyze_finish_) {
            last_atm_path_ = on_analyze_finish_();
            return crow::response("{\"url\":\"/download\"}");
        }
        return crow::response(500);
    });

    CROW_ROUTE(app_, "/analyze/upload").methods("POST"_method)
    ([this](const crow::request& req){
        if (on_analyze_upload_) on_analyze_upload_(req.body);
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/download")([this](){
        if (last_atm_path_.empty()) return crow::response(404);
        std::ifstream f(last_atm_path_, std::ios::binary);
        if (!f) return crow::response(404);
        std::ostringstream ss;
        ss << f.rdbuf();
        crow::response res(ss.str());
        res.add_header("Content-Type", "application/octet-stream");
        res.add_header("Content-Disposition", "attachment; filename=\"captura.atm\"");
        return res;
    });

    // Endpoints del Reproductor
    CROW_ROUTE(app_, "/player/load").methods("POST"_method)
    ([this](const crow::request& req){
        if (on_player_load_) on_player_load_(req.body);
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/player/play").methods("POST"_method)
    ([this](){
        if (on_player_play_) on_player_play_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/player/pause").methods("POST"_method)
    ([this](){
        if (on_player_pause_) on_player_pause_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/player/resume").methods("POST"_method)
    ([this](){
        if (on_player_resume_) on_player_resume_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/player/stop").methods("POST"_method)
    ([this](){
        if (on_player_stop_) on_player_stop_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/player/seek").methods("POST"_method)
    ([this](const crow::request& req){
        if (on_player_seek_) {
            auto body = crow::json::load(req.body);
            if (body && body.has("timestamp")) {
                on_player_seek_(body["timestamp"].d());
            }
        }
        return crow::response(200);
    });

    // Endpoints del Comparador
    CROW_ROUTE(app_, "/comparator/load").methods("POST"_method)
    ([this](const crow::request& req){
        if (on_comparator_load_) on_comparator_load_(req.body);
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/comparator/start").methods("POST"_method)
    ([this](){
        if (on_comparator_start_) on_comparator_start_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/comparator/play-from-match").methods("POST"_method)
    ([this](){
        if (on_comparator_play_from_match_) on_comparator_play_from_match_();
        return crow::response(200);
    });

    CROW_ROUTE(app_, "/comparator/result").methods("GET"_method)
    ([this](){
        if (on_comparator_result_) return crow::response(on_comparator_result_());
        return crow::response("{\"status\":\"idle\"}");
    });

    // WebSocket — Analizador
    CROW_WEBSOCKET_ROUTE(app_, "/ws/analyzer")
        .onopen([this](crow::websocket::connection& conn){
            std::lock_guard<std::mutex> lock(ws_mutex_);
            analyzer_ws_ = &conn;
        })
        .onclose([this](crow::websocket::connection&, const std::string&){
            std::lock_guard<std::mutex> lock(ws_mutex_);
            analyzer_ws_ = nullptr;
        })
        .onmessage([this](crow::websocket::connection&, const std::string& data, bool is_binary){
            if (is_binary && analyzer_pcm_cb_) {
                size_t count = data.size() / sizeof(float);
                std::vector<float> pcm(count);
                std::memcpy(pcm.data(), data.data(), data.size());
                analyzer_pcm_cb_(pcm);
            }
        });

    // WebSocket — Reproductor
    CROW_WEBSOCKET_ROUTE(app_, "/ws/player")
        .onopen([this](crow::websocket::connection& conn){
            std::lock_guard<std::mutex> lock(ws_mutex_);
            player_ws_ = &conn;
        })
        .onclose([this](crow::websocket::connection&, const std::string&){
            std::lock_guard<std::mutex> lock(ws_mutex_);
            player_ws_ = nullptr;
        })
        .onmessage([](crow::websocket::connection&, const std::string&, bool){});

    // WebSocket — Comparador
    CROW_WEBSOCKET_ROUTE(app_, "/ws/comparator")
        .onopen([this](crow::websocket::connection& conn){
            std::lock_guard<std::mutex> lock(ws_mutex_);
            comparator_ws_ = &conn;
        })
        .onclose([this](crow::websocket::connection&, const std::string&){
            std::lock_guard<std::mutex> lock(ws_mutex_);
            comparator_ws_ = nullptr;
        })
        .onmessage([this](crow::websocket::connection&, const std::string& data, bool is_binary){
            if (is_binary && comparator_pcm_cb_) {
                size_t count = data.size() / sizeof(float);
                std::vector<float> pcm(count);
                std::memcpy(pcm.data(), data.data(), data.size());
                comparator_pcm_cb_(pcm);
            }
        });
}

void WebServer::start() {
    app_.port(port_).multithreaded().run();
}

void WebServer::stop() {
    app_.stop();
}
