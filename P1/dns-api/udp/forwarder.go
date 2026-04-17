package udp

import (
	"fmt"
	"net"
	"time"
)

// ForwardDNSQuery sends a DNS packet to upstreamAddr via UDP and returns the response.
// upstreamAddr format: "ip:port" (e.g. "8.8.8.8:53").
// timeoutMs is the timeout in milliseconds.
func ForwardDNSQuery(query []byte, upstreamAddr string, timeoutMs int) ([]byte, error) {
	conn, err := net.Dial("udp", upstreamAddr)
	if err != nil {
		return nil, fmt.Errorf("dial udp %s: %w", upstreamAddr, err)
	}
	defer conn.Close()

	deadline := time.Now().Add(time.Duration(timeoutMs) * time.Millisecond)
	if err := conn.SetDeadline(deadline); err != nil {
		return nil, fmt.Errorf("set deadline: %w", err)
	}

	if _, err := conn.Write(query); err != nil {
		return nil, fmt.Errorf("write query: %w", err)
	}

	buf := make([]byte, 4096)
	n, err := conn.Read(buf)
	if err != nil {
		return nil, fmt.Errorf("read response: %w", err)
	}

	if n == len(buf) {
		return nil, fmt.Errorf("respuesta truncada: se recibieron %d bytes (máximo del buffer)", n)
	}

	return buf[:n], nil
}
