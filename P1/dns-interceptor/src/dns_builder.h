#pragma once
#include "dns_packet.h"

// Build a complete DNS A-record response for the given IPv4 address string.
// Copies the original query header + question, then appends a single answer RR.
std::vector<uint8_t> build_a_response(
    const uint8_t*     query,
    size_t             query_len,
    const std::string& ip_str
);
