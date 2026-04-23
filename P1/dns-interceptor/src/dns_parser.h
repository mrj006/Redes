#pragma once
#include "dns_packet.h"

// Parse the Question section from a raw DNS UDP payload.
// Returns a DNSQuestion with empty domain on any parse error.
DNSQuestion parse_question(const uint8_t* buf, size_t len);
