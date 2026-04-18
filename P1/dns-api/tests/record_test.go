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
