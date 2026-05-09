package firebase

import (
	"context"

	"cloud.google.com/go/firestore"
)

type Filter struct {
	Path  string
	Op    string
	Value string
}

func getClient(ctx context.Context) (*firestore.Client, error) {
	app, err := connect()

	if err != nil {
		return nil, err
	}

	firestoreClient, err := app.Firestore(ctx)

	if err != nil {
		return nil, err
	}

	return firestoreClient, nil
}

func GetAll(ctx context.Context, collectionName string) ([]*firestore.DocumentSnapshot, error) {
	firestoreClient, err := getClient(ctx)

	if err != nil {
		return nil, err
	}

	defer firestoreClient.Close()

	return firestoreClient.Collection(collectionName).Documents(ctx).GetAll()
}

func Get(ctx context.Context, collectionName string, docID string) (*firestore.DocumentSnapshot, error) {
	firestoreClient, err := getClient(ctx)

	if err != nil {
		return nil, err
	}

	defer firestoreClient.Close()

	docRef := firestoreClient.Collection(collectionName).Doc(docID)

	return docRef.Get(ctx)
}

func Search(ctx context.Context, collectionName string, filter *Filter) ([]*firestore.DocumentSnapshot, error) {
	firestoreClient, err := getClient(ctx)

	if err != nil {
		return nil, err
	}

	defer firestoreClient.Close()

	if filter == nil {
		return firestoreClient.Collection(collectionName).Documents(ctx).GetAll()
	}

	return firestoreClient.Collection(collectionName).Where(filter.Path, filter.Op, filter.Value).Documents(ctx).GetAll()
}

func Add(ctx context.Context, collectionName string, docID string, data any) error {
	firestoreClient, err := getClient(ctx)

	if err != nil {
		return err
	}

	defer firestoreClient.Close()

	docRef := firestoreClient.Collection(collectionName).Doc(docID)

	_, err = docRef.Create(ctx, data)

	return err
}

func Delete(ctx context.Context, collectionName string, docID string) error {
	firestoreClient, err := getClient(ctx)

	if err != nil {
		return err
	}

	defer firestoreClient.Close()

	_, err = firestoreClient.Collection(collectionName).Doc(docID).Delete(ctx)

	return err
}

// This function can overwrite or create new documents
func Update(ctx context.Context, collectionName string, docID string, data any) error {
	firestoreClient, err := getClient(ctx)

	if err != nil {
		return err
	}

	defer firestoreClient.Close()

	_, err = firestoreClient.Collection(collectionName).Doc(docID).Set(ctx, data)

	return err
}
