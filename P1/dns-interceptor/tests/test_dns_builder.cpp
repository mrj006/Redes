#include <gtest/gtest.h>
#include "dns_builder.h"

static const uint8_t kQuerySingle[] = {
    0xAB, 0xCD,
    0x01, 0x00,
    0x00, 0x01,
    0x00, 0x00,
    0x00, 0x00,
    0x00, 0x00,
    0x06, 's','i','n','g','l','e',
    0x04, 't','e','s','t',
    0x05, 'l','o','c','a','l',
    0x00,
    0x00, 0x01,
    0x00, 0x01
};

class DNSBuilderTest : public ::testing::Test {
protected:
    std::vector<uint8_t> response;

    void SetUp() override {
        response = build_a_response(kQuerySingle, sizeof(kQuerySingle), "10.0.0.1");
    }
};

TEST_F(DNSBuilderTest, ResponseIsNotEmpty) {
    EXPECT_FALSE(response.empty());
}

TEST_F(DNSBuilderTest, PreservesQueryID) {
    ASSERT_GE(response.size(), 2u);
    EXPECT_EQ(response[0], 0xAB);
    EXPECT_EQ(response[1], 0xCD);
}

TEST_F(DNSBuilderTest, QRBitIsSetToResponse) {
    ASSERT_GE(response.size(), 3u);
    EXPECT_EQ(response[2] & 0x80, 0x80);  // QR=1
}

TEST_F(DNSBuilderTest, OpcodeIsStillZero) {
    ASSERT_GE(response.size(), 3u);
    EXPECT_EQ(response[2] & 0x78, 0x00);  // OPCODE=0
}

TEST_F(DNSBuilderTest, RABitIsSet) {
    ASSERT_GE(response.size(), 4u);
    EXPECT_EQ(response[3] & 0x80, 0x80);  // RA=1
}

TEST_F(DNSBuilderTest, ANCountIsOne) {
    ASSERT_GE(response.size(), 8u);
    uint16_t ancount = (static_cast<uint16_t>(response[6]) << 8) | response[7];
    EXPECT_EQ(ancount, 1u);
}

TEST_F(DNSBuilderTest, RDATAContainsCorrectIP) {
    // Answer RR starts with 0xC00C (pointer to question), then type, class, TTL, rdlength, rdata
    // Minimum offset: sizeof(query) + 2 (ptr) + 2 (type) + 2 (class) + 4 (TTL) + 2 (rdlen) = query_len + 12
    size_t rdata_offset = sizeof(kQuerySingle) + 2 + 2 + 2 + 4 + 2;
    ASSERT_GE(response.size(), rdata_offset + 4);
    EXPECT_EQ(response[rdata_offset + 0], 10u);
    EXPECT_EQ(response[rdata_offset + 1], 0u);
    EXPECT_EQ(response[rdata_offset + 2], 0u);
    EXPECT_EQ(response[rdata_offset + 3], 1u);
}

TEST_F(DNSBuilderTest, AnswerPointerIsCompressed) {
    // First 2 bytes of answer section must be 0xC00C
    size_t answer_start = sizeof(kQuerySingle);
    ASSERT_GE(response.size(), answer_start + 2);
    EXPECT_EQ(response[answer_start + 0], 0xC0);
    EXPECT_EQ(response[answer_start + 1], 0x0C);
}

TEST_F(DNSBuilderTest, RDLengthIsFour) {
    size_t rdlen_offset = sizeof(kQuerySingle) + 2 + 2 + 2 + 4;
    ASSERT_GE(response.size(), rdlen_offset + 2);
    uint16_t rdlen = (static_cast<uint16_t>(response[rdlen_offset]) << 8) | response[rdlen_offset + 1];
    EXPECT_EQ(rdlen, 4u);
}
