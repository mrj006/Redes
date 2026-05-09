package firebase

import (
	"context"
	"fmt"
	"os"
	"sync"

	firebase "firebase.google.com/go/v4"
	"google.golang.org/api/option"
)

// Singleton pattern returning potential error if env var is not set
var connect = sync.OnceValues(func() (*firebase.App, error) {
	ctx := context.Background()

	config := &firebase.Config{
		StorageBucket: os.Getenv("FIREBASE_STORAGE_BUCKET"),
	}

	if config.StorageBucket == "" {
		return nil, fmt.Errorf("FIREBASE_STORAGE_BUCKET env var must be set")
	}

	credentialsJSON := os.Getenv("FIREBASE_SA_JSON")

	if credentialsJSON == "" {
		return nil, fmt.Errorf("FIREBASE_SA_JSON env var must be set")
	}

	opt := option.WithAuthCredentialsJSON(option.ServiceAccount, []byte(credentialsJSON))

	app, err := firebase.NewApp(ctx, config, opt)

	if err != nil {
		return nil, fmt.Errorf("Failed to initialize Firebase app: %v", err)
	}

	return app, nil
})
