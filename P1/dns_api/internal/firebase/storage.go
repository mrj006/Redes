package firebase

import (
	"context"
	"fmt"
	"io"
	"os"
)

func GetIP2CountryDB(ctx context.Context) error {
	dbFileName := os.Getenv("IP2COUNTRY_BUCKET_FILENAME")

	if dbFileName == "" {
		return fmt.Errorf("IP2COUNTRY_BUCKET_FILENAME env var must be set")
	}

	localPath := os.Getenv("IP2COUNTRY_LOCAL_FILENAME")

	if localPath == "" {
		return fmt.Errorf("IP2COUNTRY_LOCAL_FILENAME env var must be set")
	}

	return getFileFromStorage(ctx, dbFileName, localPath)
}

func GetIP2CityDB(ctx context.Context) error {
	dbFileName := os.Getenv("IP2CITY_BUCKET_FILENAME")

	if dbFileName == "" {
		return fmt.Errorf("IP2CITY_BUCKET_FILENAME env var must be set")
	}

	localPath := os.Getenv("IP2CITY_LOCAL_FILENAME")

	if localPath == "" {
		return fmt.Errorf("IP2CITY_LOCAL_FILENAME env var must be set")
	}

	return getFileFromStorage(ctx, dbFileName, localPath)
}

func getFileFromStorage(ctx context.Context, remoteFilePath string, localFilePath string) error {
	app, err := connect()

	if err != nil {
		return err
	}

	storageClient, err := app.Storage(ctx)

	if err != nil {
		return fmt.Errorf("error getting storage client: %v", err)
	}

	bucket, err := storageClient.DefaultBucket()

	if err != nil {
		return fmt.Errorf("error getting default bucket: %v", err)
	}

	reader, err := bucket.Object(remoteFilePath).NewReader(ctx)

	if err != nil {
		return fmt.Errorf("error creating reader for object %s: %v", remoteFilePath, err)
	}

	defer reader.Close()

	localFile, err := os.Create(localFilePath)

	if err != nil {
		return fmt.Errorf("error creating local file: %v", err)
	}

	defer localFile.Close()

	if _, err := io.Copy(localFile, reader); err != nil {
		return fmt.Errorf("error copying data to local file: %v", err)
	}

	return nil
}
