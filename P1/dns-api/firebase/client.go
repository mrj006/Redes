package firebase

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

// Client accesses Firestore via REST API.
type Client struct {
	projectID  string
	apiKey     string
	baseURL    string
	httpClient *http.Client
}

// DNSRecord represents a document from the dns_records collection.
type DNSRecord struct {
	Type        string       `json:"type"`
	IP          string       `json:"ip"`
	IPs         []string     `json:"ips"`
	WeightedIPs []WeightedIP `json:"weighted_ips"`
	GeoIPs      []GeoIP      `json:"geo_ips"`
}

// WeightedIP is an IP with its associated weight.
type WeightedIP struct {
	IP     string `json:"ip"`
	Weight int    `json:"weight"`
}

// GeoIP is a group of IPs associated with a country.
type GeoIP struct {
	Country string   `json:"country"`
	IPs     []string `json:"ips"`
}

// IPHealth represents the health state of an IP.
type IPHealth struct {
	Healthy   bool               `json:"healthy"`
	Votes     map[string]bool    `json:"votes"`
	LatencyMs map[string]float64 `json:"latency_ms"`
}

// NewClient creates a new Firestore client.
func NewClient(projectID, apiKey string) *Client {
	return &Client{
		projectID: projectID,
		apiKey:    apiKey,
		baseURL: fmt.Sprintf(
			"https://firestore.googleapis.com/v1/projects/%s/databases/(default)/documents",
			projectID,
		),
		httpClient: &http.Client{Timeout: 5 * time.Second},
	}
}

// DomainExists checks whether a domain has a record in dns_records.
func (c *Client) DomainExists(domain string) (bool, error) {
	docURL := fmt.Sprintf("%s/dns_records/%s?key=%s", c.baseURL, url.PathEscape(domain), c.apiKey)
	resp, err := c.httpClient.Get(docURL)
	if err != nil {
		return false, fmt.Errorf("firestore get: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return false, nil
	}
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return false, fmt.Errorf("firestore status %d: %s", resp.StatusCode, string(body))
	}
	return true, nil
}

// GetDNSRecord retrieves the DNS record for a domain.
func (c *Client) GetDNSRecord(domain string) (*DNSRecord, error) {
	docURL := fmt.Sprintf("%s/dns_records/%s?key=%s", c.baseURL, url.PathEscape(domain), c.apiKey)
	resp, err := c.httpClient.Get(docURL)
	if err != nil {
		return nil, fmt.Errorf("firestore get: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, fmt.Errorf("dominio no encontrado: %s", domain)
	}

	var raw map[string]interface{}
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode firestore response: %w", err)
	}
	return parseFirestoreDoc(raw)
}

// GetIPHealth retrieves the health state of an IP.
func (c *Client) GetIPHealth(ip string) (*IPHealth, error) {
	docURL := fmt.Sprintf("%s/ip_health/%s?key=%s", c.baseURL, url.PathEscape(ip), c.apiKey)
	resp, err := c.httpClient.Get(docURL)
	if err != nil {
		return nil, fmt.Errorf("firestore get: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return &IPHealth{Healthy: true}, nil
	}

	var raw map[string]interface{}
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode firestore response: %w", err)
	}
	return parseIPHealth(raw)
}

func parseFirestoreDoc(raw map[string]interface{}) (*DNSRecord, error) {
	fields, ok := raw["fields"].(map[string]interface{})
	if !ok {
		return nil, fmt.Errorf("documento sin campos fields")
	}
	record := &DNSRecord{}
	if v, ok := fields["type"]; ok {
		record.Type = stringValue(v)
	}
	if v, ok := fields["ip"]; ok {
		record.IP = stringValue(v)
	}
	if v, ok := fields["ips"]; ok {
		record.IPs = arrayStringValues(v)
	}
	if v, ok := fields["weighted_ips"]; ok {
		record.WeightedIPs = parseWeightedIPs(v)
	}
	if v, ok := fields["geo_ips"]; ok {
		record.GeoIPs = parseGeoIPs(v)
	}
	return record, nil
}

func parseIPHealth(raw map[string]interface{}) (*IPHealth, error) {
	fields, ok := raw["fields"].(map[string]interface{})
	if !ok {
		return nil, fmt.Errorf("documento sin campos fields")
	}
	health := &IPHealth{
		Votes:     make(map[string]bool),
		LatencyMs: make(map[string]float64),
	}
	if v, ok := fields["healthy"]; ok {
		health.Healthy = boolValue(v)
	}
	return health, nil
}

func stringValue(v interface{}) string {
	m, ok := v.(map[string]interface{})
	if !ok {
		return ""
	}
	s, _ := m["stringValue"].(string)
	return s
}

func boolValue(v interface{}) bool {
	m, ok := v.(map[string]interface{})
	if !ok {
		return false
	}
	b, _ := m["booleanValue"].(bool)
	return b
}

func arrayStringValues(v interface{}) []string {
	m, ok := v.(map[string]interface{})
	if !ok {
		return nil
	}
	arr, ok := m["arrayValue"].(map[string]interface{})
	if !ok {
		return nil
	}
	values, ok := arr["values"].([]interface{})
	if !ok {
		return nil
	}
	result := make([]string, 0, len(values))
	for _, val := range values {
		result = append(result, stringValue(val))
	}
	return result
}

func parseWeightedIPs(v interface{}) []WeightedIP {
	m, ok := v.(map[string]interface{})
	if !ok {
		return nil
	}
	arr, ok := m["arrayValue"].(map[string]interface{})
	if !ok {
		return nil
	}
	values, ok := arr["values"].([]interface{})
	if !ok {
		return nil
	}
	result := make([]WeightedIP, 0, len(values))
	for _, val := range values {
		mapVal, ok := val.(map[string]interface{})
		if !ok {
			continue
		}
		fields, ok := mapVal["mapValue"].(map[string]interface{})
		if !ok {
			continue
		}
		innerFields, ok := fields["fields"].(map[string]interface{})
		if !ok {
			continue
		}
		wip := WeightedIP{
			IP: stringValue(innerFields["ip"]),
		}
		if wField, ok := innerFields["weight"]; ok {
			wMap, ok := wField.(map[string]interface{})
			if ok {
				if intVal, ok := wMap["integerValue"].(string); ok {
					if _, err := fmt.Sscanf(intVal, "%d", &wip.Weight); err != nil {
						continue
					}
				}
			}
		}
		result = append(result, wip)
	}
	return result
}

func parseGeoIPs(v interface{}) []GeoIP {
	m, ok := v.(map[string]interface{})
	if !ok {
		return nil
	}
	arr, ok := m["arrayValue"].(map[string]interface{})
	if !ok {
		return nil
	}
	values, ok := arr["values"].([]interface{})
	if !ok {
		return nil
	}
	result := make([]GeoIP, 0, len(values))
	for _, val := range values {
		mapVal, ok := val.(map[string]interface{})
		if !ok {
			continue
		}
		fields, ok := mapVal["mapValue"].(map[string]interface{})
		if !ok {
			continue
		}
		innerFields, ok := fields["fields"].(map[string]interface{})
		if !ok {
			continue
		}
		geo := GeoIP{
			Country: stringValue(innerFields["country"]),
			IPs:     arrayStringValues(innerFields["ips"]),
		}
		result = append(result, geo)
	}
	return result
}
