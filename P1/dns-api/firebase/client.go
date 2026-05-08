package firebase

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Client accesses Firestore via REST API.
type Client struct {
	projectID  string
	apiKey     string
	baseURL    string
	httpClient *http.Client
}

// HealthCheck defines how the Health Checker should probe the IPs of a record.
type HealthCheck struct {
	Type          string `json:"type"`                     // "tcp" or "http"
	Interval      int    `json:"interval_s"`               // seconds between probes
	Timeout       int    `json:"timeout_ms"`               // milliseconds before probe times out
	Retries       int    `json:"retries"`                  // failed attempts before marking unhealthy
	Port          int    `json:"port,omitempty"`           // TCP only: port to connect to
	Path          string `json:"path,omitempty"`           // HTTP only: path to probe (e.g. "/health")
	ExpectedCodes []int  `json:"expected_codes,omitempty"` // HTTP only: accepted HTTP status codes
	Username      string `json:"username,omitempty"`       // HTTP only: basic auth username
	Password      string `json:"password,omitempty"`       // HTTP only: basic auth password
	Host          string `json:"host,omitempty"`           // HTTP only: custom Host header
}

// DNSRecord represents a document from the dns_records collection.
type DNSRecord struct {
	Type        string       `json:"type"`
	IP          string       `json:"ip"`
	IPs         []string     `json:"ips"`
	WeightedIPs []WeightedIP `json:"weighted_ips"`
	GeoIPs      []GeoIP      `json:"geo_ips"`
	HealthCheck *HealthCheck `json:"health_check,omitempty"`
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

// IPToCountry maps a CIDR range to a country with geolocation data.
type IPToCountry struct {
	CIDR    string  `json:"cidr"`
	Country string  `json:"country"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
}

// HealthChecker represents a registered health checker instance.
type HealthChecker struct {
	CheckerID string  `json:"checker_id"`
	Lat       float64 `json:"lat"`
	Lon       float64 `json:"lon"`
	Country   string  `json:"country"`
	City      string  `json:"city"`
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

func (c *Client) ListDNSRecords() (map[string]*DNSRecord, error) {
	colURL := fmt.Sprintf("%s/dns_records?key=%s", c.baseURL, c.apiKey)
	resp, err := c.httpClient.Get(colURL)
	if err != nil {
		return nil, fmt.Errorf("firestore list: %w", err)
	}
	defer resp.Body.Close()

	var raw map[string]interface{}
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode list response: %w", err)
	}

	result := map[string]*DNSRecord{}
	docs, ok := raw["documents"].([]interface{})
	if !ok {
		return result, nil
	}
	for _, d := range docs {
		doc, ok := d.(map[string]interface{})
		if !ok {
			continue
		}
		name, _ := doc["name"].(string)
		parts := strings.Split(name, "/")
		docID := parts[len(parts)-1]
		record, err := parseFirestoreDoc(doc)
		if err != nil {
			continue
		}
		result[docID] = record
	}
	return result, nil
}

func (c *Client) UpsertDNSRecord(domain string, record *DNSRecord) error {
	docURL := fmt.Sprintf("%s/dns_records/%s?key=%s", c.baseURL, url.PathEscape(domain), c.apiKey)
	body, err := json.Marshal(dnsRecordToFirestore(record))
	if err != nil {
		return fmt.Errorf("marshal record: %w", err)
	}
	req, err := http.NewRequest(http.MethodPatch, docURL, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("new request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("firestore patch: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("firestore patch status %d: %s", resp.StatusCode, string(b))
	}
	return nil
}

func (c *Client) DeleteDNSRecord(domain string) error {
	docURL := fmt.Sprintf("%s/dns_records/%s?key=%s", c.baseURL, url.PathEscape(domain), c.apiKey)
	req, err := http.NewRequest(http.MethodDelete, docURL, nil)
	if err != nil {
		return fmt.Errorf("new request: %w", err)
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("firestore delete: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("firestore delete status %d: %s", resp.StatusCode, string(b))
	}
	return nil
}

func (c *Client) UpdateIPHealthVote(ip, checkerID string, healthy bool, latencyMs float64) error {
	docURL := fmt.Sprintf("%s/ip_health/%s?key=%s", c.baseURL, url.PathEscape(ip), c.apiKey)

	votes := map[string]bool{}
	latencies := map[string]float64{}

	resp, err := c.httpClient.Get(docURL)
	if err != nil {
		return fmt.Errorf("firestore get: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusOK {
		var raw map[string]interface{}
		if err := json.NewDecoder(resp.Body).Decode(&raw); err == nil {
			if fields, ok := raw["fields"].(map[string]interface{}); ok {
				if v, ok := fields["votes"]; ok {
					votes = parseBoolMap(v)
				}
				if v, ok := fields["latency_ms"]; ok {
					latencies = parseFloatMap(v)
				}
			}
		}
	}

	votes[checkerID] = healthy
	latencies[checkerID] = latencyMs

	trueCount := 0
	for _, v := range votes {
		if v {
			trueCount++
		}
	}
	isHealthy := trueCount > len(votes)/2

	voteFields := map[string]interface{}{}
	for k, v := range votes {
		voteFields[k] = map[string]interface{}{"booleanValue": v}
	}
	latencyFields := map[string]interface{}{}
	for k, v := range latencies {
		latencyFields[k] = map[string]interface{}{"doubleValue": v}
	}

	doc := map[string]interface{}{
		"fields": map[string]interface{}{
			"healthy":      map[string]interface{}{"booleanValue": isHealthy},
			"votes":        map[string]interface{}{"mapValue": map[string]interface{}{"fields": voteFields}},
			"latency_ms":   map[string]interface{}{"mapValue": map[string]interface{}{"fields": latencyFields}},
			"last_checked": map[string]interface{}{"stringValue": time.Now().UTC().Format(time.RFC3339)},
		},
	}

	body, _ := json.Marshal(doc)
	req, err := http.NewRequest(http.MethodPatch, docURL, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("new request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	patchResp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("firestore patch: %w", err)
	}
	defer patchResp.Body.Close()
	if patchResp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(patchResp.Body)
		return fmt.Errorf("firestore patch status %d: %s", patchResp.StatusCode, string(b))
	}
	return nil
}

func (c *Client) UpsertChecker(checkerID string, lat, lon float64, country, city string) error {
	docURL := fmt.Sprintf("%s/health_checkers/%s?key=%s", c.baseURL, url.PathEscape(checkerID), c.apiKey)
	doc := map[string]interface{}{
		"fields": map[string]interface{}{
			"lat":       map[string]interface{}{"doubleValue": lat},
			"lon":       map[string]interface{}{"doubleValue": lon},
			"country":   map[string]interface{}{"stringValue": country},
			"city":      map[string]interface{}{"stringValue": city},
			"last_seen": map[string]interface{}{"stringValue": time.Now().UTC().Format(time.RFC3339)},
		},
	}
	body, _ := json.Marshal(doc)
	req, err := http.NewRequest(http.MethodPatch, docURL, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("new request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("firestore patch: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("firestore patch status %d: %s", resp.StatusCode, string(b))
	}
	return nil
}

func (c *Client) ListCheckers() ([]*HealthChecker, error) {
	colURL := fmt.Sprintf("%s/health_checkers?key=%s", c.baseURL, c.apiKey)
	resp, err := c.httpClient.Get(colURL)
	if err != nil {
		return nil, fmt.Errorf("firestore list: %w", err)
	}
	defer resp.Body.Close()

	var raw map[string]interface{}
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode list response: %w", err)
	}

	var result []*HealthChecker
	docs, ok := raw["documents"].([]interface{})
	if !ok {
		return result, nil
	}
	for _, d := range docs {
		doc, ok := d.(map[string]interface{})
		if !ok {
			continue
		}
		name, _ := doc["name"].(string)
		parts := strings.Split(name, "/")
		checkerID := parts[len(parts)-1]

		fields, ok := doc["fields"].(map[string]interface{})
		if !ok {
			continue
		}
		checker := &HealthChecker{CheckerID: checkerID}
		if v, ok := fields["country"]; ok {
			checker.Country = stringValue(v)
		}
		if v, ok := fields["city"]; ok {
			checker.City = stringValue(v)
		}
		if v, ok := fields["lat"]; ok {
			if m, ok := v.(map[string]interface{}); ok {
				checker.Lat, _ = m["doubleValue"].(float64)
			}
		}
		if v, ok := fields["lon"]; ok {
			if m, ok := v.(map[string]interface{}); ok {
				checker.Lon, _ = m["doubleValue"].(float64)
			}
		}
		result = append(result, checker)
	}
	return result, nil
}

func (c *Client) ListIPToCountry() ([]*IPToCountry, error) {
	colURL := fmt.Sprintf("%s/ip_to_country?key=%s", c.baseURL, c.apiKey)
	resp, err := c.httpClient.Get(colURL)
	if err != nil {
		return nil, fmt.Errorf("firestore list: %w", err)
	}
	defer resp.Body.Close()

	var raw map[string]interface{}
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode list response: %w", err)
	}

	var result []*IPToCountry
	docs, ok := raw["documents"].([]interface{})
	if !ok {
		return result, nil
	}
	for _, d := range docs {
		doc, ok := d.(map[string]interface{})
		if !ok {
			continue
		}
		name, _ := doc["name"].(string)
		parts := strings.Split(name, "/")
		docID := strings.ReplaceAll(parts[len(parts)-1], "_", "/")

		fields, ok := doc["fields"].(map[string]interface{})
		if !ok {
			continue
		}
		entry := &IPToCountry{CIDR: docID}
		if v, ok := fields["country"]; ok {
			entry.Country = stringValue(v)
		}
		if v, ok := fields["lat"]; ok {
			if m, ok := v.(map[string]interface{}); ok {
				entry.Lat, _ = m["doubleValue"].(float64)
			}
		}
		if v, ok := fields["lon"]; ok {
			if m, ok := v.(map[string]interface{}); ok {
				entry.Lon, _ = m["doubleValue"].(float64)
			}
		}
		result = append(result, entry)
	}
	return result, nil
}

func (c *Client) GetCountryForIP(ip string) (string, error) {
	clientIP := net.ParseIP(ip)
	if clientIP == nil {
		return "", fmt.Errorf("IP invalida: %s", ip)
	}
	entries, err := c.ListIPToCountry()
	if err != nil {
		return "", err
	}
	for _, entry := range entries {
		_, cidr, err := net.ParseCIDR(entry.CIDR)
		if err != nil {
			continue
		}
		if cidr.Contains(clientIP) {
			return entry.Country, nil
		}
	}
	return "", nil
}

func (c *Client) UpsertIPToCountry(cidr, country string, lat, lon float64) error {
	docID := strings.ReplaceAll(cidr, "/", "_")
	docURL := fmt.Sprintf("%s/ip_to_country/%s?key=%s", c.baseURL, url.PathEscape(docID), c.apiKey)
	doc := map[string]interface{}{
		"fields": map[string]interface{}{
			"country": map[string]interface{}{"stringValue": country},
			"lat":     map[string]interface{}{"doubleValue": lat},
			"lon":     map[string]interface{}{"doubleValue": lon},
		},
	}
	body, _ := json.Marshal(doc)
	req, err := http.NewRequest(http.MethodPatch, docURL, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("new request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("firestore patch: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("firestore patch status %d: %s", resp.StatusCode, string(b))
	}
	return nil
}

func (c *Client) DeleteIPToCountry(cidr string) error {
	docID := strings.ReplaceAll(cidr, "/", "_")
	docURL := fmt.Sprintf("%s/ip_to_country/%s?key=%s", c.baseURL, url.PathEscape(docID), c.apiKey)
	req, err := http.NewRequest(http.MethodDelete, docURL, nil)
	if err != nil {
		return fmt.Errorf("new request: %w", err)
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("firestore delete: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("firestore delete status %d: %s", resp.StatusCode, string(b))
	}
	return nil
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
	if v, ok := fields["health_check"]; ok {
		record.HealthCheck = parseHealthCheck(v)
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
	if v, ok := fields["votes"]; ok {
		health.Votes = parseBoolMap(v)
	}
	if v, ok := fields["latency_ms"]; ok {
		health.LatencyMs = parseFloatMap(v)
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

func parseHealthCheck(v interface{}) *HealthCheck {
	m, ok := v.(map[string]interface{})
	if !ok {
		return nil
	}
	mapVal, ok := m["mapValue"].(map[string]interface{})
	if !ok {
		return nil
	}
	innerFields, ok := mapVal["fields"].(map[string]interface{})
	if !ok {
		return nil
	}
	hc := &HealthCheck{}
	if t, ok := innerFields["type"]; ok {
		hc.Type = stringValue(t)
	}
	if iv, ok := innerFields["interval_s"]; ok {
		hc.Interval = intValue(iv)
	}
	if tv, ok := innerFields["timeout_ms"]; ok {
		hc.Timeout = intValue(tv)
	}
	if rv, ok := innerFields["retries"]; ok {
		hc.Retries = intValue(rv)
	}
	if portv, ok := innerFields["port"]; ok {
		hc.Port = intValue(portv)
	}
	if pv, ok := innerFields["path"]; ok {
		hc.Path = stringValue(pv)
	}
	if cv, ok := innerFields["expected_codes"]; ok {
		hc.ExpectedCodes = arrayIntValues(cv)
	}
	if uv, ok := innerFields["username"]; ok {
		hc.Username = stringValue(uv)
	}
	if pv, ok := innerFields["password"]; ok {
		hc.Password = stringValue(pv)
	}
	if hv, ok := innerFields["host"]; ok {
		hc.Host = stringValue(hv)
	}
	return hc
}

func intValue(v interface{}) int {
	m, ok := v.(map[string]interface{})
	if !ok {
		return 0
	}
	s, _ := m["integerValue"].(string)
	var result int
	fmt.Sscanf(s, "%d", &result)
	return result
}

func arrayIntValues(v interface{}) []int {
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
	result := make([]int, 0, len(values))
	for _, val := range values {
		result = append(result, intValue(val))
	}
	return result
}

func parseBoolMap(v interface{}) map[string]bool {
	result := map[string]bool{}
	m, ok := v.(map[string]interface{})
	if !ok {
		return result
	}
	mapVal, ok := m["mapValue"].(map[string]interface{})
	if !ok {
		return result
	}
	fields, ok := mapVal["fields"].(map[string]interface{})
	if !ok {
		return result
	}
	for k, val := range fields {
		result[k] = boolValue(val)
	}
	return result
}

func parseFloatMap(v interface{}) map[string]float64 {
	result := map[string]float64{}
	m, ok := v.(map[string]interface{})
	if !ok {
		return result
	}
	mapVal, ok := m["mapValue"].(map[string]interface{})
	if !ok {
		return result
	}
	fields, ok := mapVal["fields"].(map[string]interface{})
	if !ok {
		return result
	}
	for k, val := range fields {
		fm, ok := val.(map[string]interface{})
		if !ok {
			continue
		}
		if f, ok := fm["doubleValue"].(float64); ok {
			result[k] = f
		}
	}
	return result
}

func dnsRecordToFirestore(record *DNSRecord) map[string]interface{} {
	fields := map[string]interface{}{
		"type": map[string]interface{}{"stringValue": record.Type},
	}
	if record.IP != "" {
		fields["ip"] = map[string]interface{}{"stringValue": record.IP}
	}
	if len(record.IPs) > 0 {
		values := make([]interface{}, len(record.IPs))
		for i, ip := range record.IPs {
			values[i] = map[string]interface{}{"stringValue": ip}
		}
		fields["ips"] = map[string]interface{}{"arrayValue": map[string]interface{}{"values": values}}
	}
	if len(record.WeightedIPs) > 0 {
		values := make([]interface{}, len(record.WeightedIPs))
		for i, wip := range record.WeightedIPs {
			values[i] = map[string]interface{}{
				"mapValue": map[string]interface{}{
					"fields": map[string]interface{}{
						"ip":     map[string]interface{}{"stringValue": wip.IP},
						"weight": map[string]interface{}{"integerValue": fmt.Sprintf("%d", wip.Weight)},
					},
				},
			}
		}
		fields["weighted_ips"] = map[string]interface{}{"arrayValue": map[string]interface{}{"values": values}}
	}
	if len(record.GeoIPs) > 0 {
		values := make([]interface{}, len(record.GeoIPs))
		for i, geo := range record.GeoIPs {
			ipValues := make([]interface{}, len(geo.IPs))
			for j, ip := range geo.IPs {
				ipValues[j] = map[string]interface{}{"stringValue": ip}
			}
			values[i] = map[string]interface{}{
				"mapValue": map[string]interface{}{
					"fields": map[string]interface{}{
						"country": map[string]interface{}{"stringValue": geo.Country},
						"ips":     map[string]interface{}{"arrayValue": map[string]interface{}{"values": ipValues}},
					},
				},
			}
		}
		fields["geo_ips"] = map[string]interface{}{"arrayValue": map[string]interface{}{"values": values}}
	}
	if record.HealthCheck != nil {
		hcFields := map[string]interface{}{
			"type":        map[string]interface{}{"stringValue": record.HealthCheck.Type},
			"interval_s":  map[string]interface{}{"integerValue": fmt.Sprintf("%d", record.HealthCheck.Interval)},
			"timeout_ms":  map[string]interface{}{"integerValue": fmt.Sprintf("%d", record.HealthCheck.Timeout)},
			"retries":     map[string]interface{}{"integerValue": fmt.Sprintf("%d", record.HealthCheck.Retries)},
		}
		if record.HealthCheck.Port > 0 {
			hcFields["port"] = map[string]interface{}{"integerValue": fmt.Sprintf("%d", record.HealthCheck.Port)}
		}
		if record.HealthCheck.Path != "" {
			hcFields["path"] = map[string]interface{}{"stringValue": record.HealthCheck.Path}
		}
		if len(record.HealthCheck.ExpectedCodes) > 0 {
			codeValues := make([]interface{}, len(record.HealthCheck.ExpectedCodes))
			for i, code := range record.HealthCheck.ExpectedCodes {
				codeValues[i] = map[string]interface{}{"integerValue": fmt.Sprintf("%d", code)}
			}
			hcFields["expected_codes"] = map[string]interface{}{"arrayValue": map[string]interface{}{"values": codeValues}}
		}
		if record.HealthCheck.Username != "" {
			hcFields["username"] = map[string]interface{}{"stringValue": record.HealthCheck.Username}
		}
		if record.HealthCheck.Password != "" {
			hcFields["password"] = map[string]interface{}{"stringValue": record.HealthCheck.Password}
		}
		if record.HealthCheck.Host != "" {
			hcFields["host"] = map[string]interface{}{"stringValue": record.HealthCheck.Host}
		}
		fields["health_check"] = map[string]interface{}{
			"mapValue": map[string]interface{}{"fields": hcFields},
		}
	}
	return map[string]interface{}{"fields": fields}
}
