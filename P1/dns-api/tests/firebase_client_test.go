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

func testEnvOrSkip(t *testing.T, key string) string {
	t.Helper()
	val := os.Getenv(key)
	if val == "" {
		t.Skipf("variable de entorno %s no definida, saltando test de integración", key)
	}
	return val
}
