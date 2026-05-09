package server

import (
	"dns_api/internal/auth"
	"dns_api/internal/client"
	"dns_api/internal/health_checks"
	"dns_api/internal/ipdb"
	"dns_api/internal/logger"
	"dns_api/internal/records"
	"encoding/base64"
	"fmt"
	"net"
	"net/http"

	"github.com/labstack/echo/v4"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// Auth
func login(c echo.Context) error {
	username := c.QueryParam("username")
	password := c.QueryParam("password")

	if !(username != "" && password != "") {
		return c.String(http.StatusBadRequest, "Username and password query parameters are required!")
	}

	cookie, err := auth.Login(c.Request().Context(), username, password)

	if err != nil {
		return c.String(http.StatusUnauthorized, "Invalid credentials!")
	}

	return c.String(http.StatusOK, cookie)
}

// Interceptor endpoints
func recordExists(c echo.Context) error {
	name := c.QueryParam("name")

	if name == "" {
		return c.String(http.StatusBadRequest, "Name query parameter is required!")
	}

	record, err := records.GetRecord(c.Request().Context(), name)

	if err != nil {
		if status.Code(err) == codes.NotFound {
			return c.String(http.StatusNotFound, "Record not found")
		}

		logger.LogError(fmt.Errorf("error fetching records: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to fetch records")
	}

	if record == nil {
		return c.String(http.StatusNotFound, "Record not found")
	}

	return c.JSON(http.StatusOK, record)
}

func dnsResolver(c echo.Context) error {
	query := c.QueryParam("query")

	if query == "" {
		return c.String(http.StatusBadRequest, "Query parameter is required!")
	}

	decoded, err := base64.StdEncoding.DecodeString(query)

	if err != nil {
		return c.String(http.StatusBadRequest, "Invalid base64 query parameter!")
	}

	res, err := client.ForwardDNSQuery(c.Request().Context(), string(decoded))
	res.Pack()

	if err != nil {
		logger.LogError(fmt.Errorf("error forwarding DNS query: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to forward DNS query")
	}

	encoded := base64.StdEncoding.EncodeToString(res.Data)

	return c.JSON(http.StatusOK, map[string]string{"response": encoded})
}

func ip2Country(c echo.Context) error {
	ip := c.QueryParam("ip")

	if ip == "" {
		return c.String(http.StatusBadRequest, "IP query parameter is required!")
	}

	ipAddr := net.ParseIP(ip)

	if ipAddr == nil {
		return c.String(http.StatusBadRequest, "Invalid IP address!")
	}

	country, err := ipdb.GetIP2Location(c.Request().Context(), ipAddr)

	if err != nil {
		logger.LogError(fmt.Errorf("error fetching IP2Country record: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to fetch IP2Country record")
	}

	if country == nil {
		return c.String(http.StatusNotFound, "IP2Country record not found")
	}

	return c.JSON(http.StatusOK, map[string]string{"response": country.Code})
}

// Records
func getRecords(c echo.Context) error {
	records, err := records.GetRecords(c.Request().Context())

	if err != nil {
		logger.LogError(fmt.Errorf("error fetching records: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to fetch records")
	}

	return c.JSON(http.StatusOK, records)
}

func addRecord(c echo.Context) error {
	record := new(records.Record)

	if err := c.Bind(record); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	err := records.AddRecord(c.Request().Context(), *record)

	if status.Code(err) == codes.AlreadyExists {
		return c.String(http.StatusConflict, "Record already exists")
	}

	if err != nil {
		logger.LogError(fmt.Errorf("error adding record: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to add record")
	}

	return c.String(http.StatusOK, "Record added successfully")
}

func deleteRecord(c echo.Context) error {
	recordID := c.QueryParam("name")

	if recordID == "" {
		return c.String(http.StatusBadRequest, "Name query parameter is required!")
	}

	err := records.DeleteRecord(c.Request().Context(), recordID)

	if err != nil {
		logger.LogError(fmt.Errorf("error deleting record: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to delete record")
	}

	return c.String(http.StatusOK, "Record deleted successfully")
}

func updateRecord(c echo.Context) error {
	record := new(records.Record)

	if err := c.Bind(record); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	err := records.UpdateRecord(c.Request().Context(), record.Name, *record)

	if err != nil {
		logger.LogError(fmt.Errorf("error updating record: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to update record")
	}

	return c.String(http.StatusOK, "Record updated successfully")
}

func updateRecordHealth(c echo.Context) error {

	hcResponse := new(health_checks.HealthCheckResponse)

	if err := c.Bind(hcResponse); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	err := records.UpdateRecordHealth(c.Request().Context(), hcResponse)

	if err != nil {
		if status.Code(err) == codes.NotFound {
			return c.String(http.StatusNotFound, "Record not found")
		}

		logger.LogError(fmt.Errorf("error updating record health: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to update record health")
	}

	return c.String(http.StatusOK, "Record health updated successfully")
}

// IP2Location
func getIP2Locations(c echo.Context) error {
	locations, err := ipdb.GetIP2Locations(c.Request().Context())

	if err != nil {
		logger.LogError(fmt.Errorf("error fetching IP2City records: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to fetch IP2City records")
	}

	return c.JSON(http.StatusOK, locations)
}

func getIP2Location(c echo.Context) error {
	ip := c.QueryParam("ip")

	if ip == "" {
		return c.String(http.StatusBadRequest, "IP query parameter is required")

	}

	ipAddr := net.ParseIP(ip)

	if ipAddr == nil {
		return c.String(http.StatusBadRequest, "Invalid IP address")
	}

	location, err := ipdb.GetIP2Location(c.Request().Context(), ipAddr)

	if err != nil {
		logger.LogError(fmt.Errorf("error fetching IP2City record: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to fetch IP2City record")
	}

	if location == nil {
		return c.String(http.StatusNotFound, "IP2City record not found")
	}

	return c.JSON(http.StatusOK, location)
}

func addIP2Location(c echo.Context) error {
	ip2city := new(ipdb.IP2City)

	if err := c.Bind(ip2city); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	if err := ip2city.Validate(); err != nil {
		return c.String(http.StatusBadRequest, "Invalid IP address")
	}

	err := ipdb.AddIP2Location(c.Request().Context(), *ip2city)

	if err != nil {
		if status.Code(err) == codes.AlreadyExists {
			return c.String(http.StatusConflict, "IP2City record already exists")
		}

		logger.LogError(fmt.Errorf("error adding IP2City record: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to add IP2City record")
	}

	return c.String(http.StatusOK, "IP2City record added successfully")
}

func deleteIP2Location(c echo.Context) error {
	ip := c.QueryParam("ip")

	if ip == "" {
		return c.String(http.StatusBadRequest, "IP query parameter is required")
	}

	err := ipdb.DeleteIP2Location(c.Request().Context(), ip)

	if err != nil {
		logger.LogError(fmt.Errorf("error deleting IP2City record: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to delete IP2City record")
	}

	return c.String(http.StatusOK, "IP2City record deleted successfully")
}

func updateIP2Location(c echo.Context) error {
	ip2city := new(ipdb.IP2City)

	if err := c.Bind(ip2city); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	if err := ip2city.Validate(); err != nil {
		return c.String(http.StatusBadRequest, "Invalid IP address")
	}

	err := ipdb.UpdateIP2Location(c.Request().Context(), *ip2city)

	if err != nil {
		logger.LogError(fmt.Errorf("error updating IP2City record: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to update IP2City record")
	}

	return c.String(http.StatusOK, "IP2City record updated successfully")
}

// Health checkers endpoints

func getHTTPHealthChecks(c echo.Context) error {
	checks, err := health_checks.GetHTTPHealthChecks(c.Request().Context())

	if err != nil {
		logger.LogError(fmt.Errorf("error fetching HTTP health checks: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to fetch HTTP health checks")
	}

	return c.JSON(http.StatusOK, checks)
}

func getTCPHealthChecks(c echo.Context) error {
	checks, err := health_checks.GetTCPHealthChecks(c.Request().Context())

	if err != nil {
		logger.LogError(fmt.Errorf("error fetching TCP health checks: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to fetch TCP health checks")
	}

	return c.JSON(http.StatusOK, checks)
}

// Health checks CRUD

func addHTTPCheck(c echo.Context) error {
	hc := new(health_checks.HTTPHealthCheck)

	if err := c.Bind(hc); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	err := health_checks.AddHTTPHealthCheck(c.Request().Context(), *hc)

	if err != nil {
		if status.Code(err) == codes.AlreadyExists {
			return c.String(http.StatusConflict, "HTTP health check already exists")
		}

		logger.LogError(fmt.Errorf("error adding HTTP health check: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to add HTTP health check")
	}

	return c.String(http.StatusOK, "HTTP health check added successfully")
}

func deleteHTTPCheck(c echo.Context) error {
	id := c.QueryParam("id")

	if id == "" {
		return c.String(http.StatusBadRequest, "ID query parameter is required")
	}

	err := health_checks.DeleteHTTPHealthCheck(c.Request().Context(), id)

	if err != nil {
		logger.LogError(fmt.Errorf("error deleting HTTP health check: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to delete HTTP health check")
	}

	return c.String(http.StatusOK, "HTTP health check deleted successfully")
}

func updateHTTPCheck(c echo.Context) error {
	hc := new(health_checks.HTTPHealthCheck)

	if err := c.Bind(hc); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	err := health_checks.UpdateHTTPHealthCheck(c.Request().Context(), *hc)

	if err != nil {
		logger.LogError(fmt.Errorf("error updating HTTP health check: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to update HTTP health check")
	}

	return c.String(http.StatusOK, "HTTP health check updated successfully")
}

func addTCPCheck(c echo.Context) error {
	hc := new(health_checks.TCPHealthCheck)

	if err := c.Bind(hc); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	err := health_checks.AddTCPHealthCheck(c.Request().Context(), *hc)

	if err != nil {
		if status.Code(err) == codes.AlreadyExists {
			return c.String(http.StatusConflict, "TCP health check already exists")
		}

		logger.LogError(fmt.Errorf("error adding TCP health check: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to add TCP health check")
	}

	return c.String(http.StatusOK, "TCP health check added successfully")
}

func deleteTCPCheck(c echo.Context) error {
	ip := c.QueryParam("ip")

	if ip == "" {
		return c.String(http.StatusBadRequest, "IP query parameter is required")
	}

	err := health_checks.DeleteTCPHealthCheck(c.Request().Context(), ip)

	if err != nil {
		logger.LogError(fmt.Errorf("error deleting TCP health check: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to delete TCP health check")
	}

	return c.String(http.StatusOK, "TCP health check deleted successfully")
}

func updateTCPCheck(c echo.Context) error {
	hc := new(health_checks.TCPHealthCheck)

	if err := c.Bind(hc); err != nil {
		return c.String(http.StatusBadRequest, "Invalid request body")
	}

	err := health_checks.UpdateTCPHealthCheck(c.Request().Context(), *hc)

	if err != nil {
		logger.LogError(fmt.Errorf("error updating TCP health check: %v", err))
		return c.String(http.StatusInternalServerError, "Failed to update TCP health check")
	}

	return c.String(http.StatusOK, "TCP health check updated successfully")
}
