#include "dns_parser.h"

DNSQuestion parse_question(const uint8_t* buf, size_t len) {
    DNSQuestion result;

    if (!buf || len < 12) return result;

    size_t offset = 12; // skip 12-byte DNS header
    bool first = true;

    while (offset < len) {
        uint8_t label_len = buf[offset++];

        if (label_len == 0) break; // root label — end of QNAME

        if (offset + label_len > len) return DNSQuestion{}; // buffer overrun

        if (!first) result.domain += '.';
        result.domain.append(reinterpret_cast<const char*>(buf + offset), label_len);
        offset += label_len;
        first = false;
    }

    if (offset + 4 > len) return DNSQuestion{}; // need 4 bytes for qtype + qclass

    result.qtype  = (static_cast<uint16_t>(buf[offset])     << 8) | buf[offset + 1];
    result.qclass = (static_cast<uint16_t>(buf[offset + 2]) << 8) | buf[offset + 3];
    result.raw_end = offset + 4;

    return result;
}
