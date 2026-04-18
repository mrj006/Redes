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
