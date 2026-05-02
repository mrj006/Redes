#include <gtest/gtest.h>
#include <map>
#include <string>
#include "record_selector.h"

// ── single ────────────────────────────────────────────────────────────────

TEST(RecordSelector, SingleReturnsIp) {
    DNSRecord rec; rec.type = "single"; rec.ip = "1.2.3.4";
    ClientContext ctx{"10.0.0.1", ""};
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "1.2.3.4");
}

TEST(RecordSelector, SingleReturnsEmptyWhenNoIp) {
    DNSRecord rec; rec.type = "single"; rec.ip = "";
    ClientContext ctx{"", ""};
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "");
}

// ── multi (round-robin) ───────────────────────────────────────────────────

TEST(RecordSelector, MultiRoundRobin) {
    DNSRecord rec; rec.type = "multi";
    rec.ips = {"10.0.0.1", "10.0.0.2", "10.0.0.3"};
    ClientContext ctx{"", ""};

    std::map<std::string, int> seen;
    // 9 llamadas: con round-robin cada IP debe aparecer exactamente 3 veces
    for (int i = 0; i < 9; i++)
        seen[select_ip(rec, ctx, nullptr)]++;

    EXPECT_EQ(seen["10.0.0.1"], 3);
    EXPECT_EQ(seen["10.0.0.2"], 3);
    EXPECT_EQ(seen["10.0.0.3"], 3);
}

TEST(RecordSelector, MultiReturnsEmptyOnEmptyList) {
    DNSRecord rec; rec.type = "multi";
    ClientContext ctx{"", ""};
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "");
}

// ── weight ────────────────────────────────────────────────────────────────

TEST(RecordSelector, WeightAlwaysReturnsOne) {
    DNSRecord rec; rec.type = "weight";
    rec.weighted_ips = {{"10.0.0.1", 1}};
    ClientContext ctx{"", ""};
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "10.0.0.1");
}

TEST(RecordSelector, WeightRespectsDistribution) {
    DNSRecord rec; rec.type = "weight";
    rec.weighted_ips = {{"10.0.0.1", 90}, {"10.0.0.2", 10}};
    ClientContext ctx{"", ""};

    int count1 = 0, count2 = 0;
    for (int i = 0; i < 1000; i++) {
        std::string ip = select_ip(rec, ctx, nullptr);
        if (ip == "10.0.0.1") count1++;
        else                   count2++;
    }
    // Con 90/10: tolerancia de ±15%, esperamos 750–1000 para la IP pesada
    EXPECT_GT(count1, 750);
    EXPECT_LT(count2, 250);
}

// ── geo ───────────────────────────────────────────────────────────────────

TEST(RecordSelector, GeoMatchesCountry) {
    DNSRecord rec; rec.type = "geo";
    rec.geo_ips = {{"CR", {"10.1.0.1"}}, {"US", {"10.2.0.1"}}};
    ClientContext ctx{"", "CR"};
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "10.1.0.1");
}

TEST(RecordSelector, GeoFallsBackToDefault) {
    DNSRecord rec; rec.type = "geo";
    rec.geo_ips = {{"default", {"10.0.0.99"}}, {"US", {"10.2.0.1"}}};
    ClientContext ctx{"", "JP"};  // no hay entrada para JP
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "10.0.0.99");
}

TEST(RecordSelector, GeoFallsBackToAnyIpWhenNoMatch) {
    DNSRecord rec; rec.type = "geo";
    rec.geo_ips = {{"US", {"10.2.0.1"}}};
    ClientContext ctx{"", "JP"};
    // Sin "default" ni match, retorna la primera IP disponible
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "10.2.0.1");
}

// ── round-trip (sin API real: fallback a primera IP) ─────────────────────

TEST(RecordSelector, RoundTripFallsBackToFirstIpWithoutApi) {
    DNSRecord rec; rec.type = "round-trip";
    rec.ips = {"10.0.0.1", "10.0.0.2"};
    ClientContext ctx{"", "CR"};
    // Sin APIClient real el selector cae en ips.front()
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "10.0.0.1");
}

TEST(RecordSelector, RoundTripReturnsEmptyOnEmptyList) {
    DNSRecord rec; rec.type = "round-trip";
    ClientContext ctx{"", ""};
    EXPECT_EQ(select_ip(rec, ctx, nullptr), "");
}
