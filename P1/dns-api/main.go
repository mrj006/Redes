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
	router.GET("/api/exists", handlers.NewExistsHandler(projectID, apiKey))
	router.POST("/api/dns_resolver", handlers.NewDNSResolverHandler(upstreamDNS))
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
