package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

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
