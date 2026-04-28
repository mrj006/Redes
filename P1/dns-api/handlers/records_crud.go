package handlers

import (
	"dns-api/firebase"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

func NewListRecordsHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		records, err := client.ListDNSRecords()
		if err != nil {
			log.Printf("ListDNSRecords error: %v", err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible listar los registros"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"records": records})
	}
}

type dnsRecordRequest struct {
	Domain      string                `json:"domain"`
	Type        string                `json:"type" binding:"required"`
	IP          string                `json:"ip"`
	IPs         []string              `json:"ips"`
	WeightedIPs []firebase.WeightedIP `json:"weighted_ips"`
	GeoIPs      []firebase.GeoIP      `json:"geo_ips"`
	HealthCheck *firebase.HealthCheck `json:"health_check"`
}

func NewCreateRecordHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		var req dnsRecordRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo type requerido"})
			return
		}
		if req.Domain == "" {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo domain requerido"})
			return
		}
		record := &firebase.DNSRecord{
			Type:        req.Type,
			IP:          req.IP,
			IPs:         req.IPs,
			WeightedIPs: req.WeightedIPs,
			GeoIPs:      req.GeoIPs,
			HealthCheck: req.HealthCheck,
		}
		if err := client.UpsertDNSRecord(req.Domain, record); err != nil {
			log.Printf("UpsertDNSRecord error for %s: %v", req.Domain, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible crear el registro"})
			return
		}
		ctx.JSON(http.StatusCreated, gin.H{"ok": true, "domain": req.Domain})
	}
}

func NewUpdateRecordHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		domain := ctx.Param("domain")
		var req dnsRecordRequest
		if err := ctx.ShouldBindJSON(&req); err != nil {
			ctx.JSON(http.StatusBadRequest, gin.H{"error": "campo type requerido"})
			return
		}
		record := &firebase.DNSRecord{
			Type:        req.Type,
			IP:          req.IP,
			IPs:         req.IPs,
			WeightedIPs: req.WeightedIPs,
			GeoIPs:      req.GeoIPs,
			HealthCheck: req.HealthCheck,
		}
		if err := client.UpsertDNSRecord(domain, record); err != nil {
			log.Printf("UpsertDNSRecord error for %s: %v", domain, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible actualizar el registro"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}

func NewDeleteRecordHandler(projectID, apiKey string) gin.HandlerFunc {
	client := firebase.NewClient(projectID, apiKey)
	return func(ctx *gin.Context) {
		domain := ctx.Param("domain")
		if err := client.DeleteDNSRecord(domain); err != nil {
			log.Printf("DeleteDNSRecord error for %s: %v", domain, err)
			ctx.JSON(http.StatusInternalServerError, gin.H{"error": "no fue posible eliminar el registro"})
			return
		}
		ctx.JSON(http.StatusOK, gin.H{"ok": true})
	}
}
