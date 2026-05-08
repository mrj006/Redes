#include "record_selector.h"
#include <atomic>
#include <random>

static std::atomic<uint64_t> round_robin_counter{0};

static std::string pick_weighted(const std::vector<WeightedIP>& weighted_ips) {
    int total = 0;
    for (const auto& entry : weighted_ips) total += entry.weight;
    if (total == 0) return "";

    thread_local std::mt19937 rng{std::random_device{}()};
    int roll = std::uniform_int_distribution<int>{0, total - 1}(rng);

    int cumulative = 0;
    for (const auto& entry : weighted_ips) {
        cumulative += entry.weight;
        if (roll < cumulative) return entry.ip;
    }
    return weighted_ips.back().ip;
}

static std::string pick_geo(const std::vector<GeoEntry>& geo_ips, const std::string& country) {
    const GeoEntry* fallback = nullptr;

    for (const auto& entry : geo_ips) {
        if (entry.country == country && !entry.ips.empty()) {
            thread_local std::mt19937 rng{std::random_device{}()};
            size_t idx = std::uniform_int_distribution<size_t>{0, entry.ips.size() - 1}(rng);
            return entry.ips[idx];
        }
        if (entry.country == "default") fallback = &entry;
    }

    if (fallback && !fallback->ips.empty()) return fallback->ips[0];

    for (const auto& entry : geo_ips) {
        if (!entry.ips.empty()) return entry.ips[0];
    }
    return "";
}

static std::string pick_round_trip(const std::vector<std::string>& ips,
                                    APIClient* api,
                                    const ClientContext& ctx) {
    if (ips.empty()) return "";
    if (!api) return ips.front();

    // 1. Encontrar el checker más cercano al cliente por coincidencia de país.
    auto checkers = api->get_checkers();
    std::string best_checker_id;
    for (const auto& c : checkers) {
        if (c.country == ctx.country && !c.id.empty()) {
            best_checker_id = c.id;
            break;
        }
    }
    // 2. Seleccionar IP según el checker encontrado, o mínimo global si no hay match.
    std::string best_ip;
    double best_latency = 1e18;

    if (best_checker_id.empty()) {
        // Fallback: mínimo global sobre todos los checkers y todas las IPs healthy.
        for (const auto& ip : ips) {
            if (!api->ip_is_healthy(ip)) continue;
            auto latencies = api->get_ip_latencies(ip);
            for (const auto& kv : latencies) {
                if (kv.second < best_latency) {
                    best_latency = kv.second;
                    best_ip      = ip;
                }
            }
        }
        if (!best_ip.empty()) return best_ip;
        for (const auto& ip : ips)
            if (api->ip_is_healthy(ip)) return ip;
        return ips.front();
    }

    // Match por país: usar latencias del checker más cercano.
    for (const auto& ip : ips) {
        if (!api->ip_is_healthy(ip)) continue;
        auto latencies = api->get_ip_latencies(ip);
        auto it = latencies.find(best_checker_id);
        if (it != latencies.end() && it->second < best_latency) {
            best_latency = it->second;
            best_ip      = ip;
        }
    }

    if (best_ip.empty()) {
        for (const auto& ip : ips)
            if (api->ip_is_healthy(ip)) return ip;
        return ips.front();
    }
    return best_ip;
}

std::string select_ip(DNSRecord& record, const ClientContext& ctx, APIClient* api) {
    if (record.type == "single") {
        return record.ip;
    }

    if (record.type == "multi") {
        if (record.ips.empty()) return "";
        uint64_t index = round_robin_counter.fetch_add(1) % record.ips.size();
        return record.ips[index];
    }

    if (record.type == "weight") {
        return pick_weighted(record.weighted_ips);
    }

    if (record.type == "geo") {
        return pick_geo(record.geo_ips, ctx.country);
    }

    if (record.type == "round-trip") {
        return pick_round_trip(record.ips, api, ctx);
    }

    return record.ip;
}
