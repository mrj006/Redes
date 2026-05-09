package middleware

import (
	"dns_api/internal/auth"
	"dns_api/internal/logger"
	"fmt"
	"net/http"

	"github.com/labstack/echo/v4"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func CookieAuth(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c echo.Context) error {
		cookie := c.QueryParam("token")

		if cookie == "" {
			return c.String(http.StatusBadRequest, "Authentication parameter is required!")
		}

		username := c.QueryParam("user")

		if username == "" {
			return c.String(http.StatusBadRequest, "User parameter is required!")
		}

		authenticated, err := auth.Authenticate(c.Request().Context(), username, cookie)

		if err != nil {
			if status.Code(err) == codes.NotFound {
				return c.String(http.StatusUnauthorized, "unauthorized")
			}

			logger.LogError(fmt.Errorf("Authentication error: %w", err))
			return c.String(http.StatusInternalServerError, "Internal server error")
		}

		if !authenticated {
			return c.String(http.StatusUnauthorized, "Unauthorized!")
		}

		return next(c)
	}
}
