package client

import (
	"context"
	"fmt"
	"os"

	"codeberg.org/miekg/dns"
)

func ForwardDNSQuery(ctx context.Context, message string) (*dns.Msg, error) {
	dnsServer := os.Getenv("REMOTE_DNS")

	if dnsServer == "" {
		return nil, fmt.Errorf("REMOTE_DNS environment variable is not set")
	}

	msg := new(dns.Msg)
	msg.Data = []byte(message)
	err := msg.Unpack()

	if err != nil {
		return nil, fmt.Errorf("failed to unpack DNS message: %w", err)
	}

	res, err := dns.Exchange(ctx, msg, "udp", dnsServer)

	if err != nil {
		return nil, fmt.Errorf("DNS query failed: %w", err)
	}

	if res == nil {
		return nil, fmt.Errorf("no response received from DNS server")
	}

	return res, nil
}
