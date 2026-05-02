#include "api_client.h"
#include <curl/curl.h>
#include <cstring>

// ── libcurl write callback ────────────────────────────────────────────────

static size_t write_callback(char* ptr, size_t size, size_t nmemb, void* userdata) {
    static_cast<std::string*>(userdata)->append(ptr, size * nmemb);
    return size * nmemb;
}

// ── Constructor ───────────────────────────────────────────────────────────

APIClient::APIClient(const std::string& base_url) : base_url_(base_url) {}

// ── Base64 (standard encoding: +/) ───────────────────────────────────────

static const char kB64Chars[] =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

std::string APIClient::base64_encode(const uint8_t* buf, size_t len) {
    std::string out;
    out.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
        uint32_t group = static_cast<uint32_t>(buf[i]) << 16;
        if (i + 1 < len) group |= static_cast<uint32_t>(buf[i + 1]) << 8;
        if (i + 2 < len) group |= buf[i + 2];
        out += kB64Chars[(group >> 18) & 0x3F];
        out += kB64Chars[(group >> 12) & 0x3F];
        out += (i + 1 < len) ? kB64Chars[(group >> 6) & 0x3F] : '=';
        out += (i + 2 < len) ? kB64Chars[group & 0x3F]        : '=';
    }
    return out;
}

static uint8_t b64_val(char c) {
    if (c >= 'A' && c <= 'Z') return static_cast<uint8_t>(c - 'A');
    if (c >= 'a' && c <= 'z') return static_cast<uint8_t>(c - 'a' + 26);
    if (c >= '0' && c <= '9') return static_cast<uint8_t>(c - '0' + 52);
    if (c == '+') return 62;
    if (c == '/') return 63;
    return 0xFF;
}

std::vector<uint8_t> APIClient::base64_decode(const std::string& encoded) {
    std::vector<uint8_t> out;
    out.reserve((encoded.size() / 4) * 3);
    uint32_t group = 0;
    int bits = 0;
    for (char c : encoded) {
        if (c == '=') break;
        uint8_t val = b64_val(c);
        if (val == 0xFF) continue;
        group = (group << 6) | val;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push_back(static_cast<uint8_t>((group >> bits) & 0xFF));
        }
    }
    return out;
}

// ── HTTP helpers (each call creates its own CURL* handle — thread-safe) ──

std::string APIClient::http_get(const std::string& url) {
    CURL* curl = curl_easy_init();
    if (!curl) return "";
    std::string response;
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_callback);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &response);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 5L);
    curl_easy_perform(curl);
    curl_easy_cleanup(curl);
    return response;
}

std::string APIClient::http_post_json(const std::string& url, const std::string& body) {
    CURL* curl = curl_easy_init();
    if (!curl) return "";
    std::string response;
    struct curl_slist* headers = nullptr;
    headers = curl_slist_append(headers, "Content-Type: application/json");
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_POST, 1L);
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body.c_str());
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_callback);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &response);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 5L);
    curl_easy_perform(curl);
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    return response;
}

// ── Interceptor endpoints ─────────────────────────────────────────────────

std::vector<uint8_t> APIClient::forward_dns_packet(const std::vector<uint8_t>& pkt) {
    std::string encoded = base64_encode(pkt.data(), pkt.size());
    std::string body    = "{\"data\":\"" + encoded + "\"}";
    std::string json    = http_post_json(base_url_ + "/api/dns_resolver", body);

    // Extract value of "data" field from {"data":"<base64>"}
    auto pos = json.find("\"data\":\"");
    if (pos == std::string::npos) return {};
    pos += 8;
    auto end = json.find('"', pos);
    if (end == std::string::npos) return {};

    return base64_decode(json.substr(pos, end - pos));
}

static std::string extract_string(const std::string& json, const std::string& key) {
    auto pos = json.find("\"" + key + "\":\"");
    if (pos == std::string::npos) return "";
    pos += key.size() + 4;
    auto end = json.find('"', pos);
    return (end == std::string::npos) ? "" : json.substr(pos, end - pos);
}

static std::vector<std::string> extract_string_array(const std::string& json, const std::string& key) {
    std::vector<std::string> result;
    auto pos = json.find("\"" + key + "\":[");
    if (pos == std::string::npos) return result;
    pos += key.size() + 4;
    auto end = json.find(']', pos);
    if (end == std::string::npos) return result;
    std::string array = json.substr(pos, end - pos);
    size_t cur = 0;
    while ((cur = array.find('"', cur)) != std::string::npos) {
        ++cur;
        auto close = array.find('"', cur);
        if (close == std::string::npos) break;
        result.push_back(array.substr(cur, close - cur));
        cur = close + 1;
    }
    return result;
}

bool APIClient::domain_exists(const std::string& domain) {
    std::string response = http_get(base_url_ + "/api/exists?domain=" + domain);
    return response.find("\"exists\":true") != std::string::npos;
}

std::optional<DNSRecord> APIClient::get_dns_record(const std::string& domain) {
    std::string json = http_get(base_url_ + "/api/record?domain=" + domain);
    if (json.empty() || json.find("error") != std::string::npos) return std::nullopt;
    return parse_record_json(json);
}

bool APIClient::ip_is_healthy(const std::string& ip) {
    std::string response = http_get(base_url_ + "/api/ip_health?ip=" + ip);
    if (response.empty() || response.find("\"healthy\"") == std::string::npos) return true;
    return response.find("\"healthy\":true") != std::string::npos;
}

std::string APIClient::ip_to_country(const std::string& ip) {
    std::string response = http_get(base_url_ + "/api/ip_to_country/lookup?ip=" + ip);
    return extract_string(response, "country");
}

std::vector<CheckerInfo> APIClient::get_checkers() {
    std::string json = http_get(base_url_ + "/api/checkers");
    std::vector<CheckerInfo> result;
    if (json.empty()) return result;

    // {"checkers":[{"checker_id":"...","country":"...","lat":X,"lon":Y},...]}
    auto arr_pos = json.find("\"checkers\":[");
    if (arr_pos == std::string::npos) return result;
    arr_pos += 12;

    size_t cur = arr_pos;
    while (cur < json.size()) {
        auto obj_start = json.find('{', cur);
        if (obj_start == std::string::npos) break;
        int depth = 0;
        size_t obj_end = obj_start;
        for (; obj_end < json.size(); ++obj_end) {
            if (json[obj_end] == '{') depth++;
            else if (json[obj_end] == '}') { --depth; if (depth == 0) break; }
        }
        std::string entry = json.substr(obj_start, obj_end - obj_start + 1);

        CheckerInfo ci;
        ci.id      = extract_string(entry, "checker_id");
        ci.country = extract_string(entry, "country");
        auto lat_pos = entry.find("\"lat\":");
        if (lat_pos != std::string::npos) {
            try { ci.lat = std::stod(entry.substr(lat_pos + 6)); } catch (...) {}
        }
        auto lon_pos = entry.find("\"lon\":");
        if (lon_pos != std::string::npos) {
            try { ci.lon = std::stod(entry.substr(lon_pos + 6)); } catch (...) {}
        }
        if (!ci.id.empty()) result.push_back(ci);
        cur = obj_end + 1;
        if (cur < json.size() && json[cur] == ']') break;
    }
    return result;
}

std::map<std::string, double> APIClient::get_ip_latencies(const std::string& ip) {
    std::string json = http_get(base_url_ + "/api/ip_health?ip=" + ip);
    std::map<std::string, double> result;
    if (json.empty()) return result;

    // {"healthy":bool,"votes":{...},"latency_ms":{"checker-1":12.5,...}}
    auto lat_pos = json.find("\"latency_ms\":{");
    if (lat_pos == std::string::npos) return result;
    lat_pos += 14;
    auto lat_end = json.find('}', lat_pos);
    if (lat_end == std::string::npos) return result;

    std::string lat_map = json.substr(lat_pos, lat_end - lat_pos);
    size_t cur = 0;
    while (cur < lat_map.size()) {
        auto key_start = lat_map.find('"', cur);
        if (key_start == std::string::npos) break;
        key_start++;
        auto key_end = lat_map.find('"', key_start);
        if (key_end == std::string::npos) break;
        std::string key = lat_map.substr(key_start, key_end - key_start);
        auto colon = lat_map.find(':', key_end);
        if (colon == std::string::npos) break;
        double val = 0.0;
        try { val = std::stod(lat_map.substr(colon + 1)); } catch (...) {}
        result[key] = val;
        cur = lat_map.find(',', colon);
        if (cur == std::string::npos) break;
        cur++;
    }
    return result;
}

DNSRecord APIClient::parse_record_json(const std::string& json) {
    DNSRecord record;
    record.type = extract_string(json, "type");
    record.ip   = extract_string(json, "ip");
    record.ips  = extract_string_array(json, "ips");

    // weighted_ips: array of {"ip":"...","weight":N}
    auto pos = json.find("\"weighted_ips\":[");
    if (pos != std::string::npos) {
        pos += 16;
        auto end = json.find(']', pos);
        std::string arr = json.substr(pos, end - pos);
        size_t cur = 0;
        while ((cur = arr.find('{', cur)) != std::string::npos) {
            auto close = arr.find('}', cur);
            if (close == std::string::npos) break;
            std::string entry = arr.substr(cur, close - cur + 1);
            WeightedIP wip;
            wip.ip = extract_string(entry, "ip");
            auto wpos = entry.find("\"weight\":");
            if (wpos != std::string::npos) wip.weight = std::stoi(entry.substr(wpos + 9));
            if (!wip.ip.empty()) record.weighted_ips.push_back(wip);
            cur = close + 1;
        }
    }

    // geo_ips: array of {"country":"...","ips":[...]}
    // Uses bracket depth counting because each entry contains a nested array.
    pos = json.find("\"geo_ips\":[");
    if (pos != std::string::npos) {
        pos += 11; // skip past "geo_ips":[
        size_t depth = 1, end = pos;
        while (end < json.size() && depth > 0) {
            if (json[end] == '[') depth++;
            else if (json[end] == ']') depth--;
            if (depth > 0) end++;
        }
        std::string arr = json.substr(pos, end - pos);
        size_t cur = 0;
        while ((cur = arr.find('{', cur)) != std::string::npos) {
            // find matching } accounting for nested []
            size_t d = 0, close = cur;
            for (; close < arr.size(); close++) {
                if (arr[close] == '{') d++;
                else if (arr[close] == '}') { d--; if (d == 0) break; }
            }
            if (d != 0) break;
            std::string entry = arr.substr(cur, close - cur + 1);
            GeoEntry geo;
            geo.country = extract_string(entry, "country");
            geo.ips     = extract_string_array(entry, "ips");
            if (!geo.country.empty()) record.geo_ips.push_back(geo);
            cur = close + 1;
        }
    }

    return record;
}
