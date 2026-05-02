#pragma once
#include "dns_packet.h"
#include <optional>
#include <string>
#include <vector>

class APIClient {
public:
    explicit APIClient(const std::string& base_url);

    bool                     domain_exists(const std::string& domain);
    std::optional<DNSRecord> get_dns_record(const std::string& domain);
    bool                     ip_is_healthy(const std::string& ip);
    std::string              ip_to_country(const std::string& ip);
    std::vector<uint8_t>     forward_dns_packet(const std::vector<uint8_t>& pkt);

private:
    std::string base_url_;

    std::string http_get(const std::string& url);
    std::string http_post_json(const std::string& url, const std::string& body);

    static std::string          base64_encode(const uint8_t* buf, size_t len);
    static std::vector<uint8_t> base64_decode(const std::string& encoded);
    static DNSRecord            parse_record_json(const std::string& json);
};
