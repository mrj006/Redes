#include "analyzer/analyzer.h"
#include "comparator/comparator.h"
#include "core/wav_reader.h"
#include "player/player.h"
#include "server/web_server.h"
#include <fstream>
#include <iostream>
#include <memory>

int main() {
    const int SAMPLE_RATE = 44100;
    const int FRAME_SIZE  = 4096;
    const std::string ATM_OUTPUT_PATH = "/tmp/autrum_output.atm";

    auto analyzer   = std::make_shared<Analyzer>(SAMPLE_RATE, FRAME_SIZE);
    auto player     = std::make_shared<Player>();
    auto comparator = std::make_shared<Comparator>(SAMPLE_RATE, FRAME_SIZE);
    WebServer server(8080);

    // --- Analizador: PCM en tiempo real desde microfono ---
    // El AudioWorklet envia bloques de 128 muestras; el FFT necesita FRAME_SIZE (4096).
    // Acumulamos muestras hasta completar un frame antes de procesar.
    server.set_analyzer_pcm_callback([&, analyzer](const std::vector<float>& pcm) {
        static std::vector<float> pcm_buffer;
        static double ts = 0.0;

        pcm_buffer.insert(pcm_buffer.end(), pcm.begin(), pcm.end());

        while (static_cast<int>(pcm_buffer.size()) >= FRAME_SIZE) {
            std::vector<float> chunk(pcm_buffer.begin(), pcm_buffer.begin() + FRAME_SIZE);
            pcm_buffer.erase(pcm_buffer.begin(), pcm_buffer.begin() + FRAME_SIZE);

            auto frame = analyzer->process_pcm(chunk, ts);
            ts += static_cast<double>(FRAME_SIZE) / SAMPLE_RATE;

            std::string json = "{\"time_domain\":[";
            for (size_t i = 0; i < frame.time_domain.size(); i++) {
                if (i) json += ",";
                json += std::to_string(frame.time_domain[i]);
            }
            json += "],\"fft\":[";
            for (size_t i = 0; i < frame.fft.size(); i++) {
                if (i) json += ",";
                json += std::to_string(frame.fft[i]);
            }
            json += "],\"timestamp\":" + std::to_string(ts) + "}";
            server.send_analyzer_frame(json);
        }
    });

    server.on_analyze_start_    = [&]{ analyzer->start(); };
    server.on_analyze_stop_     = [&]{ analyzer->stop(); };
    server.on_analyze_continue_ = [&]{ analyzer->continue_recording(); };
    server.on_analyze_finish_   = [&]() -> std::string {
        analyzer->finish(ATM_OUTPUT_PATH);
        return ATM_OUTPUT_PATH;
    };
    server.on_analyze_upload_ = [&](const std::string& wav_data) {
        const std::string tmp = "/tmp/upload.wav";
        {
            std::ofstream f(tmp, std::ios::binary);
            f.write(wav_data.data(), wav_data.size());
        }
        WavData wav = WavReader::read(tmp);

        // Mezclar a mono si es estereo
        std::vector<float> mono;
        mono.reserve(wav.samples.size() / wav.channels);
        for (size_t i = 0; i < wav.samples.size(); i += wav.channels) {
            float sum = 0.0f;
            for (int c = 0; c < wav.channels; c++) sum += wav.samples[i + c];
            mono.push_back(sum / wav.channels);
        }

        analyzer->start();
        for (size_t offset = 0; offset + FRAME_SIZE <= mono.size(); offset += FRAME_SIZE) {
            std::vector<float> pcm_frame(mono.begin() + offset,
                                          mono.begin() + offset + FRAME_SIZE);
            double ts = static_cast<double>(offset) / wav.sample_rate;
            auto af = analyzer->process_pcm(pcm_frame, ts);

            std::string json = "{\"time_domain\":[";
            for (size_t i = 0; i < af.time_domain.size(); i++) {
                if (i) json += ",";
                json += std::to_string(af.time_domain[i]);
            }
            json += "],\"fft\":[";
            for (size_t i = 0; i < af.fft.size(); i++) {
                if (i) json += ",";
                json += std::to_string(af.fft[i]);
            }
            json += "],\"timestamp\":" + std::to_string(ts) + "}";
            server.send_analyzer_frame(json);
        }
        analyzer->finish(ATM_OUTPUT_PATH);
    };

    // --- Reproductor ---
    server.on_player_load_ = [&](const std::string& atm_data) {
        const std::string tmp = "/tmp/player_load.atm";
        {
            std::ofstream f(tmp, std::ios::binary);
            f.write(atm_data.data(), atm_data.size());
        }
        player->load(tmp);
    };
    server.on_player_play_   = [&]{ player->play(); };
    server.on_player_pause_  = [&]{ player->pause(); };
    server.on_player_resume_ = [&]{ player->resume(); };
    server.on_player_stop_   = [&]{ player->stop(); };
    server.on_player_seek_   = [&](double ts){ player->seek(ts); };

    player->set_frame_callback([&](const PlayerFrame& frame) {
        std::string json = "{\"pcm\":[";
        for (size_t i = 0; i < frame.pcm.size(); i++) {
            if (i) json += ",";
            json += std::to_string(frame.pcm[i]);
        }
        json += "],\"time_domain\":[";
        for (size_t i = 0; i < frame.time_domain.size(); i++) {
            if (i) json += ",";
            json += std::to_string(frame.time_domain[i]);
        }
        json += "],\"fft\":[";
        for (size_t i = 0; i < frame.fft.size(); i++) {
            if (i) json += ",";
            json += std::to_string(frame.fft[i]);
        }
        json += "],\"timestamp\":" + std::to_string(frame.timestamp) + "}";
        server.send_player_frame(json);
    });

    // --- Comparador ---
    server.on_comparator_load_ = [&](const std::string& atm_data) {
        const std::string tmp = "/tmp/comp_ref.atm";
        {
            std::ofstream f(tmp, std::ios::binary);
            f.write(atm_data.data(), atm_data.size());
        }
        comparator->load_reference(tmp);
    };

    static std::vector<std::vector<float>> comp_frames;
    static std::vector<float> comp_pcm_buffer;

    server.on_comparator_start_ = [&]{
        comp_frames.clear();
        comp_pcm_buffer.clear();

        auto ref_spectrum = comparator->get_reference_spectrum();
        if (!ref_spectrum.empty()) {
            std::string json = "{\"status\":\"reference\",\"fft\":[";
            for (size_t i = 0; i < ref_spectrum.size(); i++) {
                if (i) json += ",";
                json += std::to_string(ref_spectrum[i]);
            }
            json += "]}";
            server.send_comparator_result(json);
        }
    };

    server.set_comparator_pcm_callback([&](const std::vector<float>& pcm) {
        comp_pcm_buffer.insert(comp_pcm_buffer.end(), pcm.begin(), pcm.end());

        while (static_cast<int>(comp_pcm_buffer.size()) >= FRAME_SIZE) {
            std::vector<float> chunk(comp_pcm_buffer.begin(),
                                     comp_pcm_buffer.begin() + FRAME_SIZE);
            comp_pcm_buffer.erase(comp_pcm_buffer.begin(),
                                   comp_pcm_buffer.begin() + FRAME_SIZE);

            auto input_fft = comparator->compute_fft(chunk);
            std::string frame_json = "{\"status\":\"frame\",\"fft\":[";
            for (size_t i = 0; i < input_fft.size(); i++) {
                if (i) frame_json += ",";
                frame_json += std::to_string(input_fft[i]);
            }
            frame_json += "]}";
            server.send_comparator_result(frame_json);

            comp_frames.push_back(chunk);
            if (comp_frames.size() >= 10) {
                auto result = comparator->compare(comp_frames);
                std::string json = "{\"status\":\"done\",\"confidence\":"
                    + std::to_string(result.confidence) + ",\"timestamp\":"
                    + std::to_string(result.timestamp) + "}";
                server.send_comparator_result(json);
                comp_frames.clear();
            }
        }
    });

    server.on_comparator_play_from_match_ = [&]{
        // El frontend llama directamente a /player/seek con el timestamp recibido
    };

    std::cout << "Autrum corriendo en http://localhost:8080\n";
    server.start();
    return 0;
}
