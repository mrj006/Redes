package health_checks

import (
	"fmt"
	"net"
	"net/http"
	"net/url"
)

type TCPHealthCheck struct {
	Name     string `json:"name"`
	Ip       string `json:"ip"`
	Timeout  uint32 `json:"timeout"`
	Retries  uint32 `json:"retries"`
	Interval uint32 `json:"interval"`
	Port     uint32 `json:"port"`
}

func (h TCPHealthCheck) Validate() error {
	if h.Name == "" {
		return fmt.Errorf("name is required")
	}

	if h.Ip == "" {
		return fmt.Errorf("ip is required")
	}

	if net.ParseIP(h.Ip) == nil {
		return fmt.Errorf("invalid IP address: %s", h.Ip)
	}

	if h.Timeout == 0 {
		return fmt.Errorf("timeout is required")
	}

	if !(h.Retries > 0 && h.Interval > 0) {
		return fmt.Errorf("retries and interval must be greater than 0, if using any")
	}

	if h.Port < 1 || h.Port > 65535 {
		return fmt.Errorf("invalid port number: %d", h.Port)
	}

	return nil
}

type HTTPHealthCheck struct {
	TCPHealthCheck
	URL    string `json:"url"`
	Status uint32 `json:"status"`
	Auth   bool   `json:"auth"`
	User   string `json:"user"`
	Pass   string `json:"pass"`
}

func (h HTTPHealthCheck) Validate() error {
	if err := h.TCPHealthCheck.Validate(); err != nil {
		return err
	}

	if h.URL == "" {
		return fmt.Errorf("url is required")
	}

	_, err := url.Parse(h.URL)

	if err != nil {
		return fmt.Errorf("invalid url: %s", h.URL)
	}

	// StatusText function can verify if a given int is a valid HTTP status code
	if http.StatusText(int(h.Status)) == "" {
		return fmt.Errorf("invalid status code: %d", h.Status)
	}

	if h.Auth && h.User != "" && h.Pass != "" {
		return fmt.Errorf("username and password are required when using authentication")
	}

	return nil
}

type HealthCheckResult struct {
	Country string `json:"country"`
	Healthy bool   `json:"up"`
	Latency uint32 `json:"rtt_ms"`
}

type HealthCheckResponse struct {
	Name    string              `json:"name"`
	IP      string              `json:"ip"`
	Healthy bool                `json:"up"`
	Results []HealthCheckResult `json:"results"`
}
