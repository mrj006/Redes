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
