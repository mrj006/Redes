package ipdb

import (
	"context"
	"fmt"
	"net"
	"os"

	"dns_api/internal/firebase"
	"dns_api/internal/logger"

	"cloud.google.com/go/firestore"
	"github.com/oschwald/maxminddb-golang"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func GetIP2Locations(ctx context.Context) ([]*IP2City, error) {
	// We give precedence to Firestore
	docs, err := firebase.GetAll(ctx, "ip2city")

	if err != nil {
		logger.LogError(fmt.Errorf("error getting IP2Locations from Firestore: %v", err))
		return nil, err
	}

	var results []*IP2City

	for _, doc := range docs {
		var temp IP2City
		doc.DataTo(&temp)
		results = append(results, &temp)
	}

	return results, nil
}

func GetIP2Location(ctx context.Context, ip net.IP) (*IP2City, error) {
	// We give precedence to Firestore
	doc, err := getIP2LocationFirestore(ctx, ip.String())

	if err != nil {
		if status.Code(err) != codes.NotFound {
			logger.LogError(fmt.Errorf("error getting IP2Location from Firestore: %v", err))
		}

		return getIP2LocationFromDB(ip)
	}

	var result IP2City
	doc.DataTo(&result)
	return &result, nil
}

func AddIP2Location(ctx context.Context, data IP2City) error {
	return firebase.Add(ctx, "ip2city", data.IP, data)
}

func DeleteIP2Location(ctx context.Context, ip string) error {
	return firebase.Delete(ctx, "ip2city", ip)
}

func UpdateIP2Location(ctx context.Context, data IP2City) error {
	_, err := getIP2LocationFirestore(ctx, data.IP)

	if err != nil {
		return err
	}

	return firebase.Update(ctx, "ip2city", data.IP, data)
}

func getIP2LocationFirestore(ctx context.Context, ip string) (*firestore.DocumentSnapshot, error) {
	ip2LocationCollection := os.Getenv("IP2LOCATION_FIRESTORE_COLLECTION")

	if ip2LocationCollection == "" {
		return nil, fmt.Errorf("%s env var must be set", "IP2LOCATION_FIRESTORE_COLLECTION")
	}

	return firebase.Get(ctx, ip2LocationCollection, ip)
}

func getIP2LocationFromDB(ip net.IP) (*IP2City, error) {
	dbFileName := os.Getenv("IP2CITY_LOCAL_FILENAME")

	if dbFileName == "" {
		return nil, fmt.Errorf("%s env var must be set", "IP2CITY_LOCAL_FILENAME")
	}

	db, err := maxminddb.Open(dbFileName)

	if err != nil {
		return nil, fmt.Errorf("error opening MMDB database: %v", err)
	}

	defer db.Close()
	var temp MMDBCity
	err = db.Lookup(ip, &temp)

	if err != nil {
		return nil, fmt.Errorf("error looking up IP in MMDB database: %v", err)
	}

	if temp.Country.IsoCode == "" {
		return nil, nil
	}

	var result IP2City
	result.IP = ip.String()
	result.Country = temp.Country.Names["en"]
	result.Code = temp.Country.IsoCode

	return &result, nil
}
