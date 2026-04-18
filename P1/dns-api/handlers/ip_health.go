package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

func NewIPHealthGetHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		ip := ctx.Query("ip")
		if ip == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "parametro ip requerido"})
			return
		}
		health, err := client.GetIPHealth(ip)
		if err != nil {
			log.Printf("GetIPHealth error for %s: %v", ip, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible obtener el estado de la IP"})
			return
		}
		ctx.JSON(http.StatusOK, health)
	}
}
