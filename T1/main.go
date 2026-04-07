package main

import (
	"log"
	"github.com/labstack/echo/v4"
)

func main() {
	e := echo.New()

	// Static files (frontend)
	e.Static("/static", "./web")

	// Main page
	e.GET("/", mainPage)

	// Analyzer routes
	e.GET("/analyzer", analyzerPage)
	// Player routes
	e.GET("/player", playerPage)
	// Comparator routes
	e.GET("/comparator", comparatorPage)

	// API endpoints (to be implemented)
	// e.POST("/api/analyze", ...)
	// e.POST("/api/play", ...)
	// e.POST("/api/compare", ...)

	log.Println("Autrum server running at http://localhost:8080")
	e.Logger.Fatal(e.Start(":8080"))

}

func mainPage(c echo.Context) error {
	return c.File("./web/main.html")
}

func analyzerPage(c echo.Context) error {
	return c.File("./web/analyzer.html")
}

func playerPage(c echo.Context) error {
	return c.File("./web/player.html")
}

func comparatorPage(c echo.Context) error {
	return c.File("./web/comparator.html")
}
