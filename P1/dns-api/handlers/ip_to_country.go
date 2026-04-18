package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

func NewListIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		entries, err := client.ListIPToCountry()
		if err != nil {
			log.Printf("ListIPToCountry error: %v", err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible listar las entradas"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"entries": entries})
	}
}

func NewLookupIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		ip := ctx.Query("ip")
		if ip == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "parametro ip requerido"})
			return
		}
		country, err := client.GetCountryForIP(ip)
		if err != nil {
			log.Printf("GetCountryForIP error for %s: %v", ip, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible determinar el país"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"country": country})
	}
}

type ipToCountryRequest struct {
	CIDR    string  `json:"cidr"`
	Country string  `json:"country" binding:"required"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
}

func NewCreateIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		var req ipToCountryRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campos cidr y country requeridos"})
			return
		}
		if req.CIDR == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo cidr requerido"})
			return
		}
		if err := client.UpsertIPToCountry(req.CIDR, req.Country, req.Lat, req.Lon); err != nil {
			log.Printf("UpsertIPToCountry error for %s: %v", req.CIDR, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible crear la entrada"})
			return
		}
		ctx.JSON(http.StatusCreated, gin.H{"ok": true})
	}
}

func NewUpdateIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		cidr := strings.ReplaceAll(ctx.Param("cidr"), "~", "/")
		var req ipToCountryRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo country requerido"})
			return
		}
		if err := client.UpsertIPToCountry(cidr, req.Country, req.Lat, req.Lon); err != nil {
			log.Printf("UpsertIPToCountry error for %s: %v", cidr, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible actualizar la entrada"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}

func NewDeleteIPToCountryHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		cidr := strings.ReplaceAll(ctx.Param("cidr"), "~", "/")
		if err := client.DeleteIPToCountry(cidr); err != nil {
			log.Printf("DeleteIPToCountry error for %s: %v", cidr, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible eliminar la entrada"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}
