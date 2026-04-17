package tests

import (
	"encoding/hex"
	"testing"

	"dns-api/udp"
)

func TestForwardDNSQuery_ReturnsResponse(t *testing.T) {
	// Valid DNS query for google.com type A
	// Transaction ID: 0xABCD, flags: 0x0100 (RD=1), QDCOUNT: 1
	rawHex := "abcd01000001000000000000" +
		"06676f6f676c6503636f6d00" + // \x06google\x03com\x00
		"00010001"                    // QTYPE=A, QCLASS=IN
	queryBytes, err := hex.DecodeString(rawHex)
	if err != nil {
		t.Fatalf("error decodificando hex del query DNS: %v", err)
	}

	response, err := udp.ForwardDNSQuery(queryBytes, "8.8.8.8:53", 3000)
	if err != nil {
		t.Fatalf("ForwardDNSQuery error: %v", err)
	}
	if len(response) < 12 {
		t.Fatalf("respuesta demasiado corta: %d bytes", len(response))
	}
	// QR bit must be 1 in response (byte 2, bit 7)
	if response[2]&0x80 == 0 {
		t.Errorf("se esperaba QR=1 en la respuesta DNS")
	}
}
