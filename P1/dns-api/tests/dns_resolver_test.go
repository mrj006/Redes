package tests

import (
	"bytes"
	"dns-api/handlers"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestDNSResolverHandler_ForwardsAndReturnsBase64Response(t *testing.T) {
	gin.SetMode(gin.TestMode)

	// DNS query for google.com type A
	rawHex := "abcd01000001000000000000" +
		"06676f6f676c6503636f6d00" +
		"00010001"
	queryBytes, err := hex.DecodeString(rawHex)
	if err != nil {
		t.Fatalf("error decodificando hex: %v", err)
	}
	encoded := base64.StdEncoding.EncodeToString(queryBytes)

	router := gin.New()
	router.POST("/api/dns_resolver", handlers.NewDNSResolverHandler("8.8.8.8:53"))

	body, _ := json.Marshal(map[string]string{"data": encoded})
	req := httptest.NewRequest(http.MethodPost, "/api/dns_resolver", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status esperado 200, got %d: %s", rr.Code, rr.Body.String())
	}
	var resp map[string]string
	if err := json.Unmarshal(rr.Body.Bytes(), &resp); err != nil {
		t.Fatalf("error decodificando respuesta JSON: %v", err)
	}
	responseBase64, ok := resp["data"]
	if !ok {
		t.Fatal("respuesta sin campo 'data'")
	}
	responseBytes, err := base64.StdEncoding.DecodeString(responseBase64)
	if err != nil {
		t.Fatalf("campo data no es BASE64 valido: %v", err)
	}
	if len(responseBytes) < 12 {
		t.Fatalf("respuesta DNS demasiado corta: %d bytes", len(responseBytes))
	}
	if responseBytes[2]&0x80 == 0 {
		t.Error("se esperaba QR=1 en la respuesta DNS")
	}
}

func TestDNSResolverHandler_ReturnsBadRequestWithoutData(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/api/dns_resolver", handlers.NewDNSResolverHandler("8.8.8.8:53"))

	req := httptest.NewRequest(http.MethodPost, "/api/dns_resolver", bytes.NewReader([]byte("{}")))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Errorf("status esperado 400, got %d", rr.Code)
	}
}
