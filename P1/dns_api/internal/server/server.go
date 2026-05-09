package server

import (
	handler "dns_api/internal/middleware"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/labstack/echo/v4"
	"github.com/labstack/echo/v4/middleware"
)

func NewServer() (*http.Server, error) {
	port, err := strconv.Atoi(os.Getenv("PORT"))

	if err != nil {
		return nil, err
	}

	// Declare Server config
	server := &http.Server{
		Addr:         fmt.Sprintf(":%d", port),
		Handler:      registerRoutes(),
		IdleTimeout:  time.Minute,
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 30 * time.Second,
	}

	return server, nil
}

func registerRoutes() http.Handler {
	e := echo.New()
	e.Use(middleware.Recover())

	e.Use(middleware.CORSWithConfig(middleware.CORSConfig{
		AllowOrigins:     []string{"https://*", "http://*"},
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"},
		AllowHeaders:     []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// Auth
	e.GET("/api/login", login)

	// Interceptor endpoints
	e.GET("/api/exists", recordExists)
	e.GET("/api/dns_resolver", dnsResolver)
	e.GET("/api/ip2country", ip2Country)

	// Records
	e.GET("/api/get_records", getRecords)
	e.POST("/api/add_record", addRecord, handler.CookieAuth)
	e.DELETE("/api/delete_record", deleteRecord, handler.CookieAuth)
	e.PUT("/api/update_record", updateRecord, handler.CookieAuth)
	e.PUT("/api/update_health", updateRecordHealth, handler.CookieAuth)

	// IP2Location
	e.GET("/api/get_ip2locations", getIP2Locations)
	e.GET("/api/get_ip2location", getIP2Location)
	e.POST("/api/add_ip2location", addIP2Location, handler.CookieAuth)
	e.DELETE("/api/delete_ip2location", deleteIP2Location, handler.CookieAuth)
	e.PUT("/api/update_ip2location", updateIP2Location, handler.CookieAuth)

	// Health checks CRUD
	e.POST("/api/add_http_check", addHTTPCheck, handler.CookieAuth)
	e.DELETE("/api/delete_http_check", deleteHTTPCheck, handler.CookieAuth)
	e.PUT("/api/update_http_check", updateHTTPCheck, handler.CookieAuth)

	e.POST("/api/add_tcp_check", addTCPCheck, handler.CookieAuth)
	e.DELETE("/api/delete_tcp_check", deleteTCPCheck, handler.CookieAuth)
	e.PUT("/api/update_tcp_check", updateTCPCheck, handler.CookieAuth)

	// Health checkers endpoints
	e.GET("/api/health_checks/http", getHTTPHealthChecks)
	e.GET("/api/health_checks/tcp", getTCPHealthChecks)
	return e
}
