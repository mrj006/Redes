package tests

import (
	"dns-api/handlers"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestExistsHandler_ReturnsTrueForKnownDomain(t *testing.T) {
	gin.SetMode(gin.TestMode)
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	router := gin.New()
	router.GET("/api/exists", handlers.NewExistsHandler(projectID, apiKey))

	req := httptest.NewRequest(http.MethodGet, "/api/exists?domain=single.test.local", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
	if rr.Body.String() != `{"exists":true}` {
		t.Errorf("body esperado {\"exists\":true}, got %s", rr.Body.String())
	}
}

func TestExistsHandler_ReturnsFalseForUnknownDomain(t *testing.T) {
	gin.SetMode(gin.TestMode)
	projectID := testEnvOrSkip(t, "FIREBASE_PROJECT_ID")
	apiKey := testEnvOrSkip(t, "FIREBASE_API_KEY")

	router := gin.New()
	router.GET("/api/exists", handlers.NewExistsHandler(projectID, apiKey))

	req := httptest.NewRequest(http.MethodGet, "/api/exists?domain=no-existe.test.local", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d", rr.Code)
	}
	if rr.Body.String() != `{"exists":false}` {
		t.Errorf("body esperado {\"exists\":false}, got %s", rr.Body.String())
	}
}

func TestExistsHandler_ReturnsBadRequestWithoutDomain(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/api/exists", handlers.NewExistsHandler("proj", "key"))

	req := httptest.NewRequest(http.MethodGet, "/api/exists", nil)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Errorf("status esperado 400, got %d", rr.Code)
	}
	if rr.Body.String() != `{"error":"parametro domain requerido"}` {
		t.Errorf("body esperado error message, got %s", rr.Body.String())
	}
}
