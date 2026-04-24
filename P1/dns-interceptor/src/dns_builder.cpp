#include "dns_builder.h"
#include <cstring>

static void append_u16(std::vector<uint8_t>& buf, uint16_t value) {
    buf.push_back(static_cast<uint8_t>(value >> 8));
    buf.push_back(static_cast<uint8_t>(value & 0xFF));
}

static void append_u32(std::vector<uint8_t>& buf, uint32_t value) {
    buf.push_back(static_cast<uint8_t>(value >> 24));
    buf.push_back(static_cast<uint8_t>((value >> 16) & 0xFF));
    buf.push_back(static_cast<uint8_t>((value >>  8) & 0xFF));
    buf.push_back(static_cast<uint8_t>(value & 0xFF));
}

std::vector<uint8_t> build_a_response(
    const uint8_t* query, size_t query_len, const std::string& ip_str)
{
    std::vector<uint8_t> response(query, query + query_len);

    // Set QR=1 (response) and RA=1 (recursion available)
    response[2] |= 0x80;
    response[3] |= 0x80;

    // ANCOUNT = 1
    response[6] = 0x00;
    response[7] = 0x01;

    // Answer RR
    append_u16(response, 0xC00C);          // NAME: pointer to question QNAME
    append_u16(response, DNS_TYPE_A);      // TYPE: A
    append_u16(response, DNS_CLASS_IN);    // CLASS: IN
    append_u32(response, DNS_TTL);         // TTL
    append_u16(response, 4);               // RDLENGTH: 4 bytes for IPv4

    // RDATA: parse "a.b.c.d" into 4 bytes
    unsigned int a = 0, b = 0, c = 0, d = 0;
    sscanf(ip_str.c_str(), "%u.%u.%u.%u", &a, &b, &c, &d);
    response.push_back(static_cast<uint8_t>(a));
    response.push_back(static_cast<uint8_t>(b));
    response.push_back(static_cast<uint8_t>(c));
    response.push_back(static_cast<uint8_t>(d));

    return response;
}
