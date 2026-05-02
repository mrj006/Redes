package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

type checkerRequest struct {
	CheckerID string  `json:"checker_id" binding:"required"`
	Lat       float64 `json:"lat"`
	Lon       float64 `json:"lon"`
	Country   string  `json:"country" binding:"required"`
	City      string  `json:"city" binding:"required"`
}

func NewCheckersHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		var req checkerRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campos checker_id, country y city requeridos"})
			return
		}
		if err := client.UpsertChecker(req.CheckerID, req.Lat, req.Lon, req.Country, req.City); err != nil {
			log.Printf("UpsertChecker error for %s: %v", req.CheckerID, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible registrar el checker"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}

func NewListCheckersHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		checkers, err := client.ListCheckers()
		if err != nil {
			log.Printf("ListCheckers error: %v", err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible listar los checkers"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"checkers": checkers})
	}
}
