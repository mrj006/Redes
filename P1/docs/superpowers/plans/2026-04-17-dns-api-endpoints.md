# DNS API — Endpoints Completos

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Completar el DNS API con todos los endpoints que necesitan el Interceptor, el Health Checker y la UI.

**Architecture:** Se extiende `firebase/client.go` con métodos de escritura y lectura de colecciones. Cada grupo de endpoints vive en su propio archivo en `handlers/`. Se actualiza `main.go` al final para registrar todas las rutas nuevas.

**Tech Stack:** Go 1.22, Gin v1.9.1, Firebase Firestore REST API. Go disponible solo vía Docker: `docker run --rm -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app golang:1.22-alpine`.

---

## Estructura de archivos

```
P1/dns-api/
├── firebase/
│   └── client.go              MODIFICAR — agregar métodos de escritura, list, ip_to_country
├── handlers/
│   ├── exists.go              existente
│   ├── dns_resolver.go        existente
│   ├── record.go              CREAR — GET /api/record
│   ├── ip_health.go           CREAR — GET /api/ip_health  +  POST /api/ip_health
│   ├── checkers.go            CREAR — POST /api/checkers
│   ├── records_crud.go        CREAR — GET/POST/PUT/DELETE /api/records
│   └── ip_to_country.go       CREAR — GET/POST/PUT/DELETE /api/ip_to_country
├── tests/
│   ├── record_test.go         CREAR
│   ├── ip_health_test.go      CREAR
│   ├── checkers_test.go       CREAR
│   ├── records_crud_test.go   CREAR
│   └── ip_to_country_test.go  CREAR
└── main.go                    MODIFICAR — registrar rutas nuevas
```

---

### Task 1: Firebase client — métodos de escritura para dns_records

**Files:**
- Modify: `P1/dns-api/firebase/client.go`
- Test: `P1/dns-api/tests/firebase_client_test.go`

- [ ] **Step 1: Agregar función `dnsRecordToFirestore` al final de client.go**

```go
// dnsRecordToFirestore converts a DNSRecord to Firestore REST document format.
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
	return map[string]interface{}{"fields": fields}
}
```

- [ ] **Step 2: Agregar métodos `ListDNSRecords`, `UpsertDNSRecord`, `DeleteDNSRecord`**

Agregar al final de `client.go`, antes de la primera función `parseFirestoreDoc`:

```go
// ListDNSRecords returns all documents from the dns_records collection.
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

// UpsertDNSRecord creates or updates a dns_records document.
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

// DeleteDNSRecord removes a document from dns_records.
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
```

- [ ] **Step 3: Agregar `"bytes"` y `"strings"` a los imports de client.go**

El bloque de imports debe quedar:
```go
import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)
```

- [ ] **Step 4: Verificar que compila**

```bash
docker run --rm -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app golang:1.22-alpine go build ./...
```
Salida esperada: sin errores.

- [ ] **Step 5: Agregar tests de integración para ListDNSRecords y UpsertDNSRecord**

Agregar al final de `P1/dns-api/tests/firebase_client_test.go`:

```go
func TestListDNSRecords_ReturnsAllRecords(t *testing.T) {
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	client := firebase.NewClient(projectID, apiKey)
	records, err := client.ListDNSRecords()
	if err != nil {
		t.Fatalf("ListDNSRecords error: %v", err)
	}
	if len(records) == 0 {
		t.Error("se esperaban registros en dns_records (correr seed.py primero)")
	}
}

func TestUpsertAndDeleteDNSRecord(t *testing.T) {
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	client := firebase.NewClient(projectID, apiKey)
	domain := "test-upsert.test.local"
	record := &firebase.DNSRecord{Type: "single", IP: "10.99.0.1"}

	if err := client.UpsertDNSRecord(domain, record); err != nil {
		t.Fatalf("UpsertDNSRecord error: %v", err)
	}
	exists, err := client.DomainExists(domain)
	if err != nil {
		t.Fatalf("DomainExists error: %v", err)
	}
	if !exists {
		t.Error("se esperaba que el dominio existiera tras el upsert")
	}
	if err := client.DeleteDNSRecord(domain); err != nil {
		t.Fatalf("DeleteDNSRecord error: %v", err)
	}
	exists, _ = client.DomainExists(domain)
	if exists {
		t.Error("se esperaba que el dominio no existiera tras el delete")
	}
}
```

- [ ] **Step 6: Correr los tests**

```bash
export $(grep -v '^#' /home/tefyq/proyectos/PO-Redes/P1/.env | grep -v '^$' | xargs)
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  -e FIREBASE_API_KEY="$FIREBASE_API_KEY" \
  -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -run "TestListDNSRecords|TestUpsertAndDelete" -v
```
Salida esperada: PASS.

- [ ] **Step 7: Commit**

```bash
cd /home/tefyq/proyectos/PO-Redes
git add P1/dns-api/firebase/client.go P1/dns-api/tests/firebase_client_test.go
git commit -m "feat: agregar métodos de escritura y listado para dns_records en cliente Firebase"
```

---

### Task 2: Firebase client — health votes, checkers, ip_to_country

**Files:**
- Modify: `P1/dns-api/firebase/client.go`
- Test: `P1/dns-api/tests/firebase_client_test.go`

- [ ] **Step 1: Agregar tipo `IPToCountry` después de `IPHealth` en client.go**

```go
// IPToCountry maps a CIDR block to a country.
type IPToCountry struct {
	CIDR    string  `json:"cidr"`
	Country string  `json:"country"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
}
```

- [ ] **Step 2: Agregar `UpdateIPHealthVote`**

```go
// UpdateIPHealthVote registers a health check result from a checker.
// It reads the current document, applies the vote, recalculates healthy, and writes back.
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

// UpsertChecker registers or updates a health checker with its location.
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
```

- [ ] **Step 3: Agregar helpers `parseBoolMap` y `parseFloatMap` al final de client.go**

```go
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
```

- [ ] **Step 4: Agregar métodos de ip_to_country**

```go
// ListIPToCountry returns all documents from the ip_to_country collection.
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

// GetCountryForIP looks up the country code for an IP address using ip_to_country CIDRs.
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

// UpsertIPToCountry creates or updates an ip_to_country document.
// cidr uses "/" notation (e.g. "10.0.0.0/8"); stored with "_" as document ID.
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

// DeleteIPToCountry removes an ip_to_country document.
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
```

- [ ] **Step 5: Agregar `"net"` a los imports de client.go**

El bloque de imports debe quedar:
```go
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
```

- [ ] **Step 6: Verificar compilación**

```bash
docker run --rm -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app golang:1.22-alpine go build ./...
```
Salida esperada: sin errores.

- [ ] **Step 7: Agregar tests de integración**

Agregar al final de `P1/dns-api/tests/firebase_client_test.go`:

```go
func TestUpdateIPHealthVote(t *testing.T) {
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	client := firebase.NewClient(projectID, apiKey)
	err := client.UpdateIPHealthVote("10.99.99.1", "checker-test", true, 15.0)
	if err != nil {
		t.Fatalf("UpdateIPHealthVote error: %v", err)
	}
	health, err := client.GetIPHealth("10.99.99.1")
	if err != nil {
		t.Fatalf("GetIPHealth error: %v", err)
	}
	if !health.Healthy {
		t.Error("se esperaba healthy=true con un voto positivo")
	}
}

func TestGetCountryForIP_ReturnsCountry(t *testing.T) {
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	client := firebase.NewClient(projectID, apiKey)
	// El seed carga 10.0.0.0/8 -> CR
	country, err := client.GetCountryForIP("10.0.0.5")
	if err != nil {
		t.Fatalf("GetCountryForIP error: %v", err)
	}
	if country != "CR" {
		t.Errorf("se esperaba country=CR, got=%s", country)
	}
}

func TestUpsertAndDeleteIPToCountry(t *testing.T) {
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	client := firebase.NewClient(projectID, apiKey)
	if err := client.UpsertIPToCountry("192.168.99.0/24", "US", 37.09, -95.71); err != nil {
		t.Fatalf("UpsertIPToCountry error: %v", err)
	}
	country, err := client.GetCountryForIP("192.168.99.10")
	if err != nil {
		t.Fatalf("GetCountryForIP error: %v", err)
	}
	if country != "US" {
		t.Errorf("se esperaba country=US, got=%s", country)
	}
	if err := client.DeleteIPToCountry("192.168.99.0/24"); err != nil {
		t.Fatalf("DeleteIPToCountry error: %v", err)
	}
}
```

- [ ] **Step 8: Correr los tests**

```bash
export $(grep -v '^#' /home/tefyq/proyectos/PO-Redes/P1/.env | grep -v '^$' | xargs)
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  -e FIREBASE_API_KEY="$FIREBASE_API_KEY" \
  -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -run "TestUpdateIPHealth|TestGetCountry|TestUpsertAndDeleteIPToCountry" -v
```
Salida esperada: PASS.

- [ ] **Step 9: Commit**

```bash
cd /home/tefyq/proyectos/PO-Redes
git add P1/dns-api/firebase/client.go P1/dns-api/tests/firebase_client_test.go
git commit -m "feat: agregar health votes, checkers y ip_to_country al cliente Firebase"
```

---

### Task 3: Handlers para el Interceptor

**Files:**
- Create: `P1/dns-api/handlers/record.go`
- Create: `P1/dns-api/handlers/ip_health.go` (solo GET por ahora)
- Create: `P1/dns-api/tests/record_test.go`
- Create: `P1/dns-api/tests/ip_health_test.go`

- [ ] **Step 1: Crear tests**

Crear `P1/dns-api/tests/record_test.go`:

```go
package tests

import (
	"dns-api/handlers"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestRecordHandler_ReturnsSingleRecord(t *testing.T) {
	gin.SetMode(gin.TestMode)
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	router := gin.New()
	router.GET("/api/record", handlers.NewRecordHandler(projectID, apiKey))

	req := httptest.NewRequest(http.MethodGet, "/api/record?domain=single.test.local", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("error decodificando respuesta: %v", err)
	}
	if body["type"] != "single" {
		t.Errorf("se esperaba type=single, got=%v", body["type"])
	}
}

func TestRecordHandler_Returns404ForUnknownDomain(t *testing.T) {
	gin.SetMode(gin.TestMode)
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	router := gin.New()
	router.GET("/api/record", handlers.NewRecordHandler(projectID, apiKey))

	req := httptest.NewRequest(http.MethodGet, "/api/record?domain=no-existe.test.local", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusNotFound {
		t.Errorf("status esperado 404, got %d", rr.Code)
	}
}

func TestRecordHandler_Returns400WithoutDomain(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/api/record", handlers.NewRecordHandler("proj", "key"))

	req := httptest.NewRequest(http.MethodGet, "/api/record", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Errorf("status esperado 400, got %d", rr.Code)
	}
}
```

Crear `P1/dns-api/tests/ip_health_test.go`:

```go
package tests

import (
	"dns-api/handlers"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestIPHealthGetHandler_ReturnsHealthForKnownIP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	router := gin.New()
	router.GET("/api/ip_health", handlers.NewIPHealthGetHandler(projectID, apiKey))

	req := httptest.NewRequest(http.MethodGet, "/api/ip_health?ip=10.0.0.1", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("error decodificando respuesta: %v", err)
	}
	if _, ok := body["healthy"]; !ok {
		t.Error("respuesta sin campo 'healthy'")
	}
}

func TestIPHealthGetHandler_Returns400WithoutIP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/api/ip_health", handlers.NewIPHealthGetHandler("proj", "key"))

	req := httptest.NewRequest(http.MethodGet, "/api/ip_health", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Errorf("status esperado 400, got %d", rr.Code)
	}
}
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

```bash
docker run --rm -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app golang:1.22-alpine go test ./tests/... -run "TestRecordHandler|TestIPHealthGetHandler" -v 2>&1 | head -20
```
Salida esperada: FAIL — `undefined: handlers.NewRecordHandler`

- [ ] **Step 3: Crear `handlers/record.go`**

```go
package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

// NewRecordHandler returns a Gin handler for GET /api/record?domain=...
func NewRecordHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		domain := ctx.Query("domain")
		if domain == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "parametro domain requerido"})
			return
		}
		record, err := client.GetDNSRecord(domain)
		if err != nil {
			log.Printf("GetDNSRecord error for %s: %v", domain, err)
			ctx.JSON(http.StatusNotFound, gin.H{"error": "dominio no encontrado"})
			return
		}
		ctx.JSON(http.StatusOK, record)
	}
}
```

- [ ] **Step 4: Crear `handlers/ip_health.go`**

```go
package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

// NewIPHealthGetHandler returns a Gin handler for GET /api/ip_health?ip=...
func NewIPHealthGetHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		ip := ctx.Query("ip")
		if ip == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "parametro ip requerido"})
			return
		}
		health, err := client.GetIPHealth(ip)
		if err != nil {
			log.Printf("GetIPHealth error for %s: %v", ip, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible obtener el estado de la IP"})
			return
		}
		ctx.JSON(http.StatusOK, health)
	}
}
```

- [ ] **Step 5: Correr los tests y verificar que pasan**

```bash
export $(grep -v '^#' /home/tefyq/proyectos/PO-Redes/P1/.env | grep -v '^$' | xargs)
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  -e FIREBASE_API_KEY="$FIREBASE_API_KEY" \
  -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -run "TestRecordHandler|TestIPHealthGetHandler" -v
```
Salida esperada: PASS.

- [ ] **Step 6: Commit**

```bash
cd /home/tefyq/proyectos/PO-Redes
git add P1/dns-api/handlers/record.go P1/dns-api/handlers/ip_health.go \
        P1/dns-api/tests/record_test.go P1/dns-api/tests/ip_health_test.go
git commit -m "feat: agregar handlers GET /api/record y GET /api/ip_health para el Interceptor"
```

---

### Task 4: Handlers para el Health Checker

**Files:**
- Modify: `P1/dns-api/handlers/ip_health.go` (agregar POST)
- Create: `P1/dns-api/handlers/checkers.go`
- Modify: `P1/dns-api/tests/ip_health_test.go` (agregar test POST)
- Create: `P1/dns-api/tests/checkers_test.go`

- [ ] **Step 1: Agregar tests para POST /api/ip_health y POST /api/checkers**

Agregar al final de `P1/dns-api/tests/ip_health_test.go`:

```go
func TestIPHealthPostHandler_AcceptsVote(t *testing.T) {
	gin.SetMode(gin.TestMode)
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	router := gin.New()
	router.POST("/api/ip_health", handlers.NewIPHealthPostHandler(projectID, apiKey))

	body := `{"ip":"10.0.0.1","checker_id":"checker-test","healthy":true,"latency_ms":12.5}`
	req := httptest.NewRequest(http.MethodPost, "/api/ip_health", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
}

func TestIPHealthPostHandler_Returns400WithoutFields(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/api/ip_health", handlers.NewIPHealthPostHandler("proj", "key"))

	req := httptest.NewRequest(http.MethodPost, "/api/ip_health", strings.NewReader("{}"))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Errorf("status esperado 400, got %d", rr.Code)
	}
}
```

Crear `P1/dns-api/tests/checkers_test.go`:

```go
package tests

import (
	"dns-api/handlers"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestCheckersHandler_RegistersChecker(t *testing.T) {
	gin.SetMode(gin.TestMode)
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	router := gin.New()
	router.POST("/api/checkers", handlers.NewCheckersHandler(projectID, apiKey))

	body := `{"checker_id":"checker-test","lat":9.9281,"lon":-84.0907,"country":"CR","city":"San Jose"}`
	req := httptest.NewRequest(http.MethodPost, "/api/checkers", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
}

func TestCheckersHandler_Returns400WithoutCheckerID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/api/checkers", handlers.NewCheckersHandler("proj", "key"))

	req := httptest.NewRequest(http.MethodPost, "/api/checkers", strings.NewReader("{}"))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Errorf("status esperado 400, got %d", rr.Code)
	}
}
```

Agregar `"strings"` a los imports de `ip_health_test.go`:
```go
import (
	"dns-api/handlers"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)
```

- [ ] **Step 2: Correr y verificar que fallan**

```bash
docker run --rm -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app golang:1.22-alpine go test ./tests/... -run "TestIPHealthPostHandler|TestCheckersHandler" -v 2>&1 | head -10
```
Salida esperada: FAIL — `undefined: handlers.NewIPHealthPostHandler`

- [ ] **Step 3: Agregar `NewIPHealthPostHandler` al final de `handlers/ip_health.go`**

```go
type ipHealthVoteRequest struct {
	IP        string  `json:"ip" binding:"required"`
	CheckerID string  `json:"checker_id" binding:"required"`
	Healthy   *bool   `json:"healthy" binding:"required"`
	LatencyMs float64 `json:"latency_ms"`
}

// NewIPHealthPostHandler returns a Gin handler for POST /api/ip_health.
func NewIPHealthPostHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		var req ipHealthVoteRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campos ip, checker_id y healthy requeridos"})
			return
		}
		if err := client.UpdateIPHealthVote(req.IP, req.CheckerID, *req.Healthy, req.LatencyMs); err != nil {
			log.Printf("UpdateIPHealthVote error for %s: %v", req.IP, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible registrar el voto"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}
```

- [ ] **Step 4: Crear `handlers/checkers.go`**

```go
package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

type checkerRequest struct {
	CheckerID string  `json:"checker_id" binding:"required"`
	Lat       float64 `json:"lat"`
	Lon       float64 `json:"lon"`
	Country   string  `json:"country" binding:"required"`
	City      string  `json:"city" binding:"required"`
}

// NewCheckersHandler returns a Gin handler for POST /api/checkers.
func NewCheckersHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		var req checkerRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campos checker_id, country y city requeridos"})
			return
		}
		if err := client.UpsertChecker(req.CheckerID, req.Lat, req.Lon, req.Country, req.City); err != nil {
			log.Printf("UpsertChecker error for %s: %v", req.CheckerID, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible registrar el checker"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}
```

- [ ] **Step 5: Correr tests y verificar que pasan**

```bash
export $(grep -v '^#' /home/tefyq/proyectos/PO-Redes/P1/.env | grep -v '^$' | xargs)
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  -e FIREBASE_API_KEY="$FIREBASE_API_KEY" \
  -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -run "TestIPHealthPostHandler|TestCheckersHandler" -v
```
Salida esperada: PASS.

- [ ] **Step 6: Commit**

```bash
cd /home/tefyq/proyectos/PO-Redes
git add P1/dns-api/handlers/ip_health.go P1/dns-api/handlers/checkers.go \
        P1/dns-api/tests/ip_health_test.go P1/dns-api/tests/checkers_test.go
git commit -m "feat: agregar handlers POST /api/ip_health y POST /api/checkers para el Health Checker"
```

---

### Task 5: DNS Records CRUD (para la UI)

**Files:**
- Create: `P1/dns-api/handlers/records_crud.go`
- Create: `P1/dns-api/tests/records_crud_test.go`

- [ ] **Step 1: Crear tests**

Crear `P1/dns-api/tests/records_crud_test.go`:

```go
package tests

import (
	"bytes"
	"dns-api/handlers"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func setupRecordsCRUDRouter(t *testing.T) *gin.Engine {
	t.Helper()
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/api/records", handlers.NewListRecordsHandler(projectID, apiKey))
	router.POST("/api/records", handlers.NewCreateRecordHandler(projectID, apiKey))
	router.PUT("/api/records/:domain", handlers.NewUpdateRecordHandler(projectID, apiKey))
	router.DELETE("/api/records/:domain", handlers.NewDeleteRecordHandler(projectID, apiKey))
	return router
}

func TestListRecordsHandler_ReturnsList(t *testing.T) {
	router := setupRecordsCRUDRouter(t)
	req := httptest.NewRequest(http.MethodGet, "/api/records", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("error decodificando respuesta: %v", err)
	}
	if _, ok := body["records"]; !ok {
		t.Error("respuesta sin campo 'records'")
	}
}

func TestCreateUpdateDeleteRecord(t *testing.T) {
	router := setupRecordsCRUDRouter(t)
	domain := "crud-test.test.local"

	// Create
	createBody := `{"domain":"crud-test.test.local","type":"single","ip":"10.88.0.1"}`
	req := httptest.NewRequest(http.MethodPost, "/api/records", bytes.NewBufferString(createBody))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("create: status esperado 201, got %d: %s", rr.Code, rr.Body.String())
	}

	// Update
	updateBody := `{"type":"single","ip":"10.88.0.2"}`
	req = httptest.NewRequest(http.MethodPut, "/api/records/"+domain, bytes.NewBufferString(updateBody))
	req.Header.Set("Content-Type", "application/json")
	rr = httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("update: status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}

	// Delete
	req = httptest.NewRequest(http.MethodDelete, "/api/records/"+domain, nil)
	rr = httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("delete: status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
}
```

- [ ] **Step 2: Correr y verificar que fallan**

```bash
docker run --rm -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app golang:1.22-alpine go test ./tests/... -run "TestListRecordsHandler|TestCreateUpdateDeleteRecord" -v 2>&1 | head -10
```
Salida esperada: FAIL — `undefined: handlers.NewListRecordsHandler`

- [ ] **Step 3: Crear `handlers/records_crud.go`**

```go
package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

// NewListRecordsHandler returns a handler for GET /api/records.
func NewListRecordsHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		records, err := client.ListDNSRecords()
		if err != nil {
			log.Printf("ListDNSRecords error: %v", err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible listar los registros"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"records": records})
	}
}

type dnsRecordRequest struct {
	Domain      string              `json:"domain"`
	Type        string              `json:"type" binding:"required"`
	IP          string              `json:"ip"`
	IPs         []string            `json:"ips"`
	WeightedIPs []firebase.WeightedIP `json:"weighted_ips"`
	GeoIPs      []firebase.GeoIP    `json:"geo_ips"`
}

// NewCreateRecordHandler returns a handler for POST /api/records.
func NewCreateRecordHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		var req dnsRecordRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo type requerido"})
			return
		}
		if req.Domain == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo domain requerido"})
			return
		}
		record := &firebase.DNSRecord{
			Type:        req.Type,
			IP:          req.IP,
			IPs:         req.IPs,
			WeightedIPs: req.WeightedIPs,
			GeoIPs:      req.GeoIPs,
		}
		if err := client.UpsertDNSRecord(req.Domain, record); err != nil {
			log.Printf("UpsertDNSRecord error for %s: %v", req.Domain, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible crear el registro"})
			return
		}
		ctx.JSON(http.StatusCreated, gin.H{"ok": true, "domain": req.Domain})
	}
}

// NewUpdateRecordHandler returns a handler for PUT /api/records/:domain.
func NewUpdateRecordHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		domain := ctx.Param("domain")
		var req dnsRecordRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo type requerido"})
			return
		}
		record := &firebase.DNSRecord{
			Type:        req.Type,
			IP:          req.IP,
			IPs:         req.IPs,
			WeightedIPs: req.WeightedIPs,
			GeoIPs:      req.GeoIPs,
		}
		if err := client.UpsertDNSRecord(domain, record); err != nil {
			log.Printf("UpsertDNSRecord error for %s: %v", domain, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible actualizar el registro"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}

// NewDeleteRecordHandler returns a handler for DELETE /api/records/:domain.
func NewDeleteRecordHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		domain := ctx.Param("domain")
		if err := client.DeleteDNSRecord(domain); err != nil {
			log.Printf("DeleteDNSRecord error for %s: %v", domain, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible eliminar el registro"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}
```

- [ ] **Step 4: Correr tests y verificar que pasan**

```bash
export $(grep -v '^#' /home/tefyq/proyectos/PO-Redes/P1/.env | grep -v '^$' | xargs)
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  -e FIREBASE_API_KEY="$FIREBASE_API_KEY" \
  -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -run "TestListRecordsHandler|TestCreateUpdateDeleteRecord" -v
```
Salida esperada: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/tefyq/proyectos/PO-Redes
git add P1/dns-api/handlers/records_crud.go P1/dns-api/tests/records_crud_test.go
git commit -m "feat: agregar CRUD de registros DNS para la UI"
```

---

### Task 6: IP to Country CRUD + registrar todas las rutas en main.go

**Files:**
- Create: `P1/dns-api/handlers/ip_to_country.go`
- Create: `P1/dns-api/tests/ip_to_country_test.go`
- Modify: `P1/dns-api/main.go`

- [ ] **Step 1: Crear tests**

Crear `P1/dns-api/tests/ip_to_country_test.go`:

```go
package tests

import (
	"bytes"
	"dns-api/handlers"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func setupIPToCountryRouter(t *testing.T) *gin.Engine {
	t.Helper()
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/api/ip_to_country", handlers.NewListIPToCountryHandler(projectID, apiKey))
	router.GET("/api/ip_to_country/lookup", handlers.NewLookupIPToCountryHandler(projectID, apiKey))
	router.POST("/api/ip_to_country", handlers.NewCreateIPToCountryHandler(projectID, apiKey))
	router.PUT("/api/ip_to_country/:cidr", handlers.NewUpdateIPToCountryHandler(projectID, apiKey))
	router.DELETE("/api/ip_to_country/:cidr", handlers.NewDeleteIPToCountryHandler(projectID, apiKey))
	return router
}

func TestListIPToCountryHandler_ReturnsList(t *testing.T) {
	router := setupIPToCountryRouter(t)
	req := httptest.NewRequest(http.MethodGet, "/api/ip_to_country", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("error decodificando respuesta: %v", err)
	}
	if _, ok := body["entries"]; !ok {
		t.Error("respuesta sin campo 'entries'")
	}
}

func TestLookupIPToCountryHandler_ReturnsCountry(t *testing.T) {
	router := setupIPToCountryRouter(t)
	// El seed carga 10.0.0.0/8 -> CR
	req := httptest.NewRequest(http.MethodGet, "/api/ip_to_country/lookup?ip=10.0.0.5", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
	var body map[string]interface{}
	json.Unmarshal(rr.Body.Bytes(), &body)
	if body["country"] != "CR" {
		t.Errorf("se esperaba country=CR, got=%v", body["country"])
	}
}

func TestCreateUpdateDeleteIPToCountry(t *testing.T) {
	router := setupIPToCountryRouter(t)

	createBody := `{"cidr":"172.30.0.0/16","country":"MX","lat":19.4326,"lon":-99.1332}`
	req := httptest.NewRequest(http.MethodPost, "/api/ip_to_country", bytes.NewBufferString(createBody))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("create: status esperado 201, got %d: %s", rr.Code, rr.Body.String())
	}

	updateBody := `{"country":"MX","lat":20.0,"lon":-100.0}`
	req = httptest.NewRequest(http.MethodPut, "/api/ip_to_country/172.30.0.0~16", bytes.NewBufferString(updateBody))
	req.Header.Set("Content-Type", "application/json")
	rr = httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("update: status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}

	req = httptest.NewRequest(http.MethodDelete, "/api/ip_to_country/172.30.0.0~16", nil)
	rr = httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("delete: status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
}
```

**Nota sobre el `:cidr` en la ruta:** Gin no acepta `/` en parámetros de ruta, por lo que el CIDR se pasa con `~` en lugar de `/` en la URL (ej: `172.30.0.0~16` → se convierte a `172.30.0.0/16` en el handler).

- [ ] **Step 2: Correr y verificar que fallan**

```bash
docker run --rm -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app golang:1.22-alpine go test ./tests/... -run "TestListIPToCountry|TestLookupIPToCountry|TestCreateUpdateDeleteIPToCountry" -v 2>&1 | head -10
```
Salida esperada: FAIL — `undefined: handlers.NewListIPToCountryHandler`

- [ ] **Step 3: Crear `handlers/ip_to_country.go`**

```go
package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// NewListIPToCountryHandler returns a handler for GET /api/ip_to_country.
func NewListIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		entries, err := client.ListIPToCountry()
		if err != nil {
			log.Printf("ListIPToCountry error: %v", err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible listar las entradas"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"entries": entries})
	}
}

// NewLookupIPToCountryHandler returns a handler for GET /api/ip_to_country/lookup?ip=...
func NewLookupIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		ip := ctx.Query("ip")
		if ip == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "parametro ip requerido"})
			return
		}
		country, err := client.GetCountryForIP(ip)
		if err != nil {
			log.Printf("GetCountryForIP error for %s: %v", ip, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible determinar el país"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"country": country})
	}
}

type ipToCountryRequest struct {
	CIDR    string  `json:"cidr"`
	Country string  `json:"country" binding:"required"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
}

// NewCreateIPToCountryHandler returns a handler for POST /api/ip_to_country.
func NewCreateIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		var req ipToCountryRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campos cidr y country requeridos"})
			return
		}
		if req.CIDR == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo cidr requerido"})
			return
		}
		if err := client.UpsertIPToCountry(req.CIDR, req.Country, req.Lat, req.Lon); err != nil {
			log.Printf("UpsertIPToCountry error for %s: %v", req.CIDR, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible crear la entrada"})
			return
		}
		ctx.JSON(http.StatusCreated, gin.H{"ok": true})
	}
}

// NewUpdateIPToCountryHandler returns a handler for PUT /api/ip_to_country/:cidr.
// The CIDR "/" must be replaced with "~" in the URL path (e.g. 10.0.0.0~8 -> 10.0.0.0/8).
func NewUpdateIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		cidr := strings.ReplaceAll(ctx.Param("cidr"), "~", "/")
		var req ipToCountryRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo country requerido"})
			return
		}
		if err := client.UpsertIPToCountry(cidr, req.Country, req.Lat, req.Lon); err != nil {
			log.Printf("UpsertIPToCountry error for %s: %v", cidr, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible actualizar la entrada"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}

// NewDeleteIPToCountryHandler returns a handler for DELETE /api/ip_to_country/:cidr.
func NewDeleteIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		cidr := strings.ReplaceAll(ctx.Param("cidr"), "~", "/")
		if err := client.DeleteIPToCountry(cidr); err != nil {
			log.Printf("DeleteIPToCountry error for %s: %v", cidr, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible eliminar la entrada"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}
```

- [ ] **Step 4: Correr tests y verificar que pasan**

```bash
export $(grep -v '^#' /home/tefyq/proyectos/PO-Redes/P1/.env | grep -v '^$' | xargs)
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  -e FIREBASE_API_KEY="$FIREBASE_API_KEY" \
  -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -run "TestListIPToCountry|TestLookupIPToCountry|TestCreateUpdateDeleteIPToCountry" -v
```
Salida esperada: PASS.

- [ ] **Step 5: Actualizar `main.go` con todas las rutas nuevas**

Reemplazar el contenido completo de `P1/dns-api/main.go`:

```go
package main

import (
	"dns-api/handlers"
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
)

func main() {
	projectID := requiredEnv("FIREBASE_PROJECT_ID")
	apiKey := requiredEnv("FIREBASE_API_KEY")
	upstreamDNS := resolveUpstreamAddr(envOrDefault("UPSTREAM_DNS", "8.8.8.8"))
	port := envOrDefault("PORT", "8080")

	router := gin.Default()

	// Interceptor
	router.GET("/api/exists", handlers.NewExistsHandler(projectID, apiKey))
	router.POST("/api/dns_resolver", handlers.NewDNSResolverHandler(upstreamDNS))
	router.GET("/api/record", handlers.NewRecordHandler(projectID, apiKey))
	router.GET("/api/ip_health", handlers.NewIPHealthGetHandler(projectID, apiKey))
	router.GET("/api/ip_to_country/lookup", handlers.NewLookupIPToCountryHandler(projectID, apiKey))

	// Health Checker
	router.POST("/api/ip_health", handlers.NewIPHealthPostHandler(projectID, apiKey))
	router.POST("/api/checkers", handlers.NewCheckersHandler(projectID, apiKey))

	// UI — DNS Records CRUD
	router.GET("/api/records", handlers.NewListRecordsHandler(projectID, apiKey))
	router.POST("/api/records", handlers.NewCreateRecordHandler(projectID, apiKey))
	router.PUT("/api/records/:domain", handlers.NewUpdateRecordHandler(projectID, apiKey))
	router.DELETE("/api/records/:domain", handlers.NewDeleteRecordHandler(projectID, apiKey))

	// UI — IP to Country CRUD
	router.GET("/api/ip_to_country", handlers.NewListIPToCountryHandler(projectID, apiKey))
	router.POST("/api/ip_to_country", handlers.NewCreateIPToCountryHandler(projectID, apiKey))
	router.PUT("/api/ip_to_country/:cidr", handlers.NewUpdateIPToCountryHandler(projectID, apiKey))
	router.DELETE("/api/ip_to_country/:cidr", handlers.NewDeleteIPToCountryHandler(projectID, apiKey))

	router.GET("/health", func(ctx *gin.Context) {
		ctx.JSON(200, gin.H{"status": "ok"})
	})

	log.Printf("dns-api escuchando en :%s", port)
	if err := router.Run(":" + port); err != nil {
		fmt.Fprintf(os.Stderr, "error iniciando servidor: %v\n", err)
		os.Exit(1)
	}
}

func requiredEnv(key string) string {
	val := os.Getenv(key)
	if val == "" {
		log.Fatalf("variable de entorno requerida: %s", key)
	}
	return val
}

func envOrDefault(key, defaultVal string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return defaultVal
}

func resolveUpstreamAddr(host string) string {
	if strings.Contains(host, ":") {
		return host
	}
	return host + ":53"
}
```

- [ ] **Step 6: Verificar compilación y todos los tests**

```bash
docker run --rm -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app golang:1.22-alpine go build ./...
```

```bash
export $(grep -v '^#' /home/tefyq/proyectos/PO-Redes/P1/.env | grep -v '^$' | xargs)
docker run --rm --network host \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  -e FIREBASE_API_KEY="$FIREBASE_API_KEY" \
  -v /home/tefyq/proyectos/PO-Redes/P1/dns-api:/app -w /app \
  golang:1.22-alpine go test ./tests/... -v
```
Salida esperada: todos los tests PASS.

- [ ] **Step 7: Rebuild Docker image y verificar /health**

```bash
cd /home/tefyq/proyectos/PO-Redes/P1
docker build -t dns-api:local ./dns-api

export $(grep -v '^#' .env | grep -v '^$' | xargs)
docker run -d --name dns-api-final \
  -e FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  -e FIREBASE_API_KEY="$FIREBASE_API_KEY" \
  -e UPSTREAM_DNS=8.8.8.8 \
  -p 8080:8080 dns-api:local

sleep 2
curl -s http://localhost:8080/health
curl -s "http://localhost:8080/api/records"
docker rm -f dns-api-final
```
Salida esperada del health: `{"status":"ok"}`
Salida esperada del records: `{"records":{...}}`

- [ ] **Step 8: Commit**

```bash
cd /home/tefyq/proyectos/PO-Redes
git add P1/dns-api/handlers/ip_to_country.go P1/dns-api/tests/ip_to_country_test.go \
        P1/dns-api/main.go
git commit -m "feat: completar DNS API con CRUD de ip_to_country y registro de todas las rutas"
```
