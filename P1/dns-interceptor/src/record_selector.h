#pragma once
#include "dns_packet.h"
#include "api_client.h"

struct ClientContext {
    std::string client_ip;
    std::string country; // populated for geo type only
};

// Select an IP from a DNSRecord based on its type.
// api is required only for round-trip (health checks). Pass nullptr for other types.
// Returns empty string if no suitable IP is found.
std::string select_ip(DNSRecord& record, const ClientContext& ctx, APIClient* api = nullptr);
