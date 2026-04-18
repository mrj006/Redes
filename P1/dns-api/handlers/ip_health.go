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

type ipHealthVoteRequest struct {
	IP        string  `json:"ip" binding:"required"`
	CheckerID string  `json:"checker_id" binding:"required"`
	Healthy   *bool   `json:"healthy" binding:"required"`
	LatencyMs float64 `json:"latency_ms"`
}

func NewIPHealthPostHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		var req ipHealthVoteRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campos ip, checker_id y healthy requeridos"})
			return
		}
		if err := client.UpdateIPHealthVote(req.IP, req.CheckerID, *req.Healthy, req.LatencyMs); err != nil {
			log.Printf("UpdateIPHealthVote error for %s: %v", req.IP, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible registrar el voto"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}
