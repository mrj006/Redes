package main

import (
	"dns-api/handlers"
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
)

func main() {
	projectID := requiredEnv("FIREBASE_PROJECT_ID")
	apiKey := requiredEnv("FIREBASE_API_KEY")
	upstreamDNS := resolveUpstreamAddr(envOrDefault("UPSTREAM_DNS", "8.8.8.8"))
	port := envOrDefault("PORT", "8080")

	router := gin.Default()

	// Interceptor
	router.GET("/api/exists", handlers.NewExistsHandler(projectID, apiKey))
	router.POST("/api/dns_resolver", handlers.NewDNSResolverHandler(upstreamDNS))
	router.GET("/api/record", handlers.NewRecordHandler(projectID, apiKey))
	router.GET("/api/ip_health", handlers.NewIPHealthGetHandler(projectID, apiKey))
	router.GET("/api/ip_to_country/lookup", handlers.NewLookupIPToCountryHandler(projectID, apiKey))

	// Health Checker
	router.POST("/api/ip_health", handlers.NewIPHealthPostHandler(projectID, apiKey))
	router.POST("/api/checkers", handlers.NewCheckersHandler(projectID, apiKey))
	router.GET("/api/checkers", handlers.NewListCheckersHandler(projectID, apiKey))

	// UI — DNS Records CRUD
	router.GET("/api/records", handlers.NewListRecordsHandler(projectID, apiKey))
	router.POST("/api/records", handlers.NewCreateRecordHandler(projectID, apiKey))
	router.PUT("/api/records/:domain", handlers.NewUpdateRecordHandler(projectID, apiKey))
	router.DELETE("/api/records/:domain", handlers.NewDeleteRecordHandler(projectID, apiKey))

	// UI — IP to Country CRUD
	router.GET("/api/ip_to_country", handlers.NewListIPToCountryHandler(projectID, apiKey))
	router.POST("/api/ip_to_country", handlers.NewCreateIPToCountryHandler(projectID, apiKey))
	router.PUT("/api/ip_to_country/:cidr", handlers.NewUpdateIPToCountryHandler(projectID, apiKey))
	router.DELETE("/api/ip_to_country/:cidr", handlers.NewDeleteIPToCountryHandler(projectID, apiKey))

	router.GET("/health", func(ctx *gin.Context) {
		ctx.JSON(200, gin.H{"status": "ok"})
	})

	log.Printf("dns-api escuchando en :%s", port)
	if err := router.Run(":" + port); err != nil {
		fmt.Fprintf(os.Stderr, "error iniciando servidor: %v\n", err)
		os.Exit(1)
	}
}

func requiredEnv(key string) string {
	val := os.Getenv(key)
	if val == "" {
		log.Fatalf("variable de entorno requerida: %s", key)
	}
	return val
}

func envOrDefault(key, defaultVal string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return defaultVal
}

func resolveUpstreamAddr(host string) string {
	if strings.Contains(host, ":") {
		return host
	}
	return host + ":53"
}
