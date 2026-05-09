package auth

import (
	"context"
	"dns_api/internal/firebase"
	"fmt"
)

func getUser(ctx context.Context, username string) (*User, error) {
	doc, err := firebase.Get(ctx, "auth", username)

	if err != nil {
		return nil, err
	}

	var user User

	if err := doc.DataTo(&user); err != nil {
		return nil, err
	}

	return &user, nil
}

func Authenticate(ctx context.Context, username string, cookie string) (bool, error) {
	user, err := getUser(ctx, username)

	if err != nil {
		return false, err
	}

	return user.Cookie == cookie, nil
}

func Login(ctx context.Context, username string, password string) (string, error) {
	user, err := getUser(ctx, username)

	if err != nil {
		return "", err
	}

	if user.Pass != password {
		return "", fmt.Errorf("invalid credentials")
	}

	return user.Cookie, nil
}
