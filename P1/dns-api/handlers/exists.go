package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

// NewExistsHandler returns a Gin handler for GET /api/exists?domain=...
func NewExistsHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		domain := ctx.Query("domain")
		if domain == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "parametro domain requerido"})
			return
		}
		exists, err := client.DomainExists(domain)
		if err != nil {
			log.Printf("DomainExists error for %s: %v", domain, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible verificar el dominio"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"exists": exists})
	}
}
