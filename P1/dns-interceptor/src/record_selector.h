#pragma once
#include "dns_packet.h"

struct ClientContext {
    std::string client_ip;
    std::string country; // populated for geo type only
};

// Select an IP from a DNSRecord based on its type.
// Returns empty string if the record is empty or type is unknown.
std::string select_ip(DNSRecord& record, const ClientContext& ctx);
