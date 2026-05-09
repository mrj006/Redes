package main

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"cloud.google.com/go/firestore"
	"cloud.google.com/go/storage"
	"github.com/joho/godotenv"

	"dns_api/internal/firebase"
	"dns_api/internal/logger"
	"dns_api/internal/server"
)

var firestoreClient *firestore.Client
var storageClient *storage.Client

func gracefulShutdown(apiServer *http.Server, done chan bool) {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	<-ctx.Done()

	logger.LogInfo("shutting down gracefully, press Ctrl+C again to force")
	stop() // Allow Ctrl+C to force shutdown

	// Setting shutdown's timeout
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := apiServer.Shutdown(ctx); err != nil {
		logger.LogError(fmt.Errorf("Server forced to shutdown with error: %v", err))
	}

	logger.LogInfo("Server exiting")

	// Reply to channel
	done <- true
}

func fetchDBFile(ctx context.Context) {
	localFileName := os.Getenv("IP2CITY_LOCAL_FILENAME")

	if localFileName == "" {
		logger.LogError(fmt.Errorf("localFileName env var must be set"))
		return
	}

	_, err := os.Stat(localFileName)

	if os.IsNotExist(err) {
		logger.LogInfo("DB file does not exist locally, fetching from Firestore")
		err = firebase.GetIP2CityDB(ctx)
	}

	if err != nil {
		logger.LogError(fmt.Errorf("error checking local DB file: %v", err))
	}

	logger.LogInfo("DB file exists on disk")
}

func load_env() {
	err := godotenv.Load()

	if err != nil {
		logger.LogError(fmt.Errorf("Failed to load .env file: " + err.Error()))
	}
}

func main() {
	ctx := context.Background()
	load_env()
	fetchDBFile(ctx)
	server, err := server.NewServer()

	if err != nil {
		logger.LogError(err)
		os.Exit(1)
	}

	// Shutdown channel
	done := make(chan bool, 1)

	go gracefulShutdown(server, done)

	logger.LogInfo(fmt.Sprintf("Starting server on port %s", os.Getenv("PORT")))

	err = server.ListenAndServe()

	if err != nil && err != http.ErrServerClosed {
		logger.LogError(err)
		panic(fmt.Sprintf("http server error: %s", err))
	}

	<-done
	logger.LogInfo("Graceful shutdown complete.")
}
