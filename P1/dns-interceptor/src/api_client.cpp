#include "api_client.h"

APIClient::APIClient(const std::string& base_url) : base_url_(base_url) {}

bool APIClient::domain_exists(const std::string& domain) {
    // TODO Task 3
    (void)domain;
    return false;
}

std::optional<DNSRecord> APIClient::get_dns_record(const std::string& domain) {
    // TODO Task 4
    (void)domain;
    return std::nullopt;
}

bool APIClient::ip_is_healthy(const std::string& ip) {
    // TODO Task 4
    (void)ip;
    return true;
}

std::string APIClient::ip_to_country(const std::string& ip) {
    // TODO Task 5
    (void)ip;
    return "";
}

std::vector<uint8_t> APIClient::forward_dns_packet(const std::vector<uint8_t>& pkt) {
    // TODO Task 3
    (void)pkt;
    return {};
}

std::string APIClient::http_get(const std::string& url) {
    // TODO Task 3
    (void)url;
    return "";
}

std::string APIClient::http_post_json(const std::string& url, const std::string& body) {
    // TODO Task 3
    (void)url; (void)body;
    return "";
}

std::string APIClient::base64_encode(const uint8_t* buf, size_t len) {
    // TODO Task 3
    (void)buf; (void)len;
    return "";
}

std::vector<uint8_t> APIClient::base64_decode(const std::string& encoded) {
    // TODO Task 3
    (void)encoded;
    return {};
}

DNSRecord APIClient::parse_record_json(const std::string& json) {
    // TODO Task 4
    (void)json;
    return {};
}
