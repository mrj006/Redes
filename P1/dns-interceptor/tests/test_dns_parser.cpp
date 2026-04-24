#include <gtest/gtest.h>
#include "dns_parser.h"

// Real DNS query bytes for "single.test.local" captured with Wireshark:
// Header: ID=0xABCD, QR=0, OPCODE=0, QDCOUNT=1
// Question: \x06single\x04test\x05local\x00, QTYPE=A(1), QCLASS=IN(1)
static const uint8_t kQuerySingle[] = {
    0xAB, 0xCD,             // ID
    0x01, 0x00,             // flags: RD=1
    0x00, 0x01,             // QDCOUNT=1
    0x00, 0x00,             // ANCOUNT=0
    0x00, 0x00,             // NSCOUNT=0
    0x00, 0x00,             // ARCOUNT=0
    // Question section: single.test.local
    0x06, 's','i','n','g','l','e',
    0x04, 't','e','s','t',
    0x05, 'l','o','c','a','l',
    0x00,                   // root label
    0x00, 0x01,             // QTYPE=A
    0x00, 0x01              // QCLASS=IN
};

// Real DNS query bytes for "geo.test.local"
static const uint8_t kQueryGeo[] = {
    0x11, 0x22,
    0x01, 0x00,
    0x00, 0x01,
    0x00, 0x00,
    0x00, 0x00,
    0x00, 0x00,
    0x03, 'g','e','o',
    0x04, 't','e','s','t',
    0x05, 'l','o','c','a','l',
    0x00,
    0x00, 0x01,
    0x00, 0x01
};

TEST(DNSParser, ExtractsDomainSingleTestLocal) {
    DNSQuestion q = parse_question(kQuerySingle, sizeof(kQuerySingle));
    EXPECT_EQ(q.domain, "single.test.local");
}

TEST(DNSParser, ExtractsQTypeA) {
    DNSQuestion q = parse_question(kQuerySingle, sizeof(kQuerySingle));
    EXPECT_EQ(q.qtype, 1u);
}

TEST(DNSParser, ExtractsQClassIN) {
    DNSQuestion q = parse_question(kQuerySingle, sizeof(kQuerySingle));
    EXPECT_EQ(q.qclass, 1u);
}

TEST(DNSParser, RawEndPointsPastQuestionSection) {
    DNSQuestion q = parse_question(kQuerySingle, sizeof(kQuerySingle));
    // 12 header + 1+6 + 1+4 + 1+5 + 1 (root) + 2 qtype + 2 qclass = 35
    EXPECT_EQ(q.raw_end, sizeof(kQuerySingle));
}

TEST(DNSParser, ExtractsDomainGeoTestLocal) {
    DNSQuestion q = parse_question(kQueryGeo, sizeof(kQueryGeo));
    EXPECT_EQ(q.domain, "geo.test.local");
}

TEST(DNSParser, ReturnsEmptyDomainOnTruncatedBuffer) {
    // Buffer too short to contain a full question
    uint8_t tiny[] = {0x00, 0x01, 0x00, 0x00};
    DNSQuestion q = parse_question(tiny, sizeof(tiny));
    EXPECT_TRUE(q.domain.empty());
}

TEST(DNSParser, ReturnsEmptyDomainOnNullBuffer) {
    DNSQuestion q = parse_question(nullptr, 0);
    EXPECT_TRUE(q.domain.empty());
}
