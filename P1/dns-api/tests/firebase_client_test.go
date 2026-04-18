package tests

import (
	"dns-api/firebase"
	"os"
	"testing"
)

func TestDomainExists_ReturnsFalseForUnknownDomain(t *testing.T) {
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	client := firebase.NewClient(projectID, apiKey)
	exists, err := client.DomainExists("dominio-que-no-existe-123456.test.local")
	if err != nil {
		t.Fatalf("DomainExists error: %v", err)
	}
	if exists {
		t.Error("se esperaba false para un dominio inexistente")
	}
}

func TestGetDNSRecord_ReturnsSingleRecord(t *testing.T) {
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	client := firebase.NewClient(projectID, apiKey)
	record, err := client.GetDNSRecord("single.test.local")
	if err != nil {
		t.Fatalf("GetDNSRecord error: %v", err)
	}
	if record.Type != "single" {
		t.Errorf("se esperaba type=single, got=%s", record.Type)
	}
	if record.IP != "10.0.0.1" {
		t.Errorf("se esperaba ip=10.0.0.1, got=%s", record.IP)
	}
}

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

func testEnvOrSkip(t *testing.T, key string) string {
	t.Helper()
	val := os.Getenv(key)
	if val == "" {
		t.Skipf("variable de entorno %s no definida, saltando test de integración", key)
	}
	return val
}
