package handlers

import (
	"dns-api/udp"
	"encoding/base64"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

type resolveRequest struct {
	Data string `json:"data" binding:"required"`
}

// NewDNSResolverHandler returns a handler for POST /api/dns_resolver.
// upstreamAddr is the upstream DNS address (e.g. "8.8.8.8:53").
func NewDNSResolverHandler(upstreamAddr string) gin.HandlerFunc {
	return func(ctx *gin.Context) {
		var req resolveRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo 'data' requerido"})
			return
		}

		queryBytes, err := base64.StdEncoding.DecodeString(req.Data)
		if err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "data no es BASE64 valido"})
			return
		}

		if len(queryBytes) < 12 {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "paquete DNS invalido: minimo 12 bytes requeridos"})
			return
		}

		responseBytes, err := udp.ForwardDNSQuery(queryBytes, upstreamAddr, 5000)
		if err != nil {
			log.Printf("ForwardDNSQuery error to %s from %s: %v", upstreamAddr, ctx.ClientIP(), err)
			ctx.JSON(http.StatusBadGateway, gin.H{"error": "no fue posible resolver la consulta DNS"})
			return
		}

		ctx.JSON(http.StatusOK, gin.H{
			"data": base64.StdEncoding.EncodeToString(responseBytes),
		})
	}
}
