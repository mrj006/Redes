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

func TestCreateRecordWithHealthCheck(t *testing.T) {
	router := setupRecordsCRUDRouter(t)
	domain := "hc-crud-test.test.local"

	body := `{
		"domain":"hc-crud-test.test.local",
		"type":"single",
		"ip":"10.88.1.1",
		"health_check":{"type":"tcp","interval":30,"timeout":5,"retries":3}
	}`
	req := httptest.NewRequest(http.MethodPost, "/api/records", bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("create: status esperado 201, got %d: %s", rr.Code, rr.Body.String())
	}

	req = httptest.NewRequest(http.MethodDelete, "/api/records/"+domain, nil)
	rr = httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("delete: status esperado 200, got %d: %s", rr.Code, rr.Body.String())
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
