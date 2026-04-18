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
