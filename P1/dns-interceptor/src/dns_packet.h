#pragma once
#include <cstdint>
#include <string>
#include <vector>

constexpr uint16_t DNS_TYPE_A   = 1;
constexpr uint16_t DNS_CLASS_IN = 1;
constexpr uint32_t DNS_TTL      = 120;

struct DNSQuestion {
    std::string domain;
    uint16_t    qtype   = 0;
    uint16_t    qclass  = 0;
    size_t      raw_end = 0; // offset past question section in raw buffer
};

struct WeightedIP {
    std::string ip;
    int         weight = 0;
};

struct GeoEntry {
    std::string              country;
    std::vector<std::string> ips;
};

struct DNSRecord {
    std::string              type;         // single|multi|weight|geo|round-trip
    std::string              ip;           // single
    std::vector<std::string> ips;          // multi, round-trip
    std::vector<WeightedIP>  weighted_ips; // weight
    std::vector<GeoEntry>    geo_ips;      // geo
};

struct CheckerInfo {
    std::string id;
    std::string country;
    double      lat = 0.0;
    double      lon = 0.0;
};

// Returns true if the packet is a standard DNS query (QR=0, OPCODE=0).
inline bool is_standard_query(const uint8_t* buf, size_t len) {
    if (len < 12) return false;
    return (buf[2] & 0x80) == 0 && (buf[2] & 0x78) == 0;
}
