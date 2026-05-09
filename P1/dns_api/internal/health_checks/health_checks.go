package health_checks

import (
	"context"
	"dns_api/internal/firebase"
	"net/url"
)

func GetHTTPHealthChecks(ctx context.Context) ([]HTTPHealthCheck, error) {
	docs, err := firebase.Search(ctx, "checks_http", nil)

	if err != nil {
		return nil, err
	}

	var httpHealthChecks []HTTPHealthCheck
	for _, doc := range docs {
		var hc HTTPHealthCheck
		if err := doc.DataTo(&hc); err != nil {
			return nil, err
		}
		httpHealthChecks = append(httpHealthChecks, hc)
	}

	return httpHealthChecks, nil
}

func GetTCPHealthChecks(ctx context.Context) ([]TCPHealthCheck, error) {
	docs, err := firebase.Search(ctx, "checks_tcp", nil)

	if err != nil {
		return nil, err
	}

	var tcpHealthChecks []TCPHealthCheck
	for _, doc := range docs {
		var hc TCPHealthCheck
		if err := doc.DataTo(&hc); err != nil {
			return nil, err
		}
		tcpHealthChecks = append(tcpHealthChecks, hc)
	}

	return tcpHealthChecks, nil
}

func AddHTTPHealthCheck(ctx context.Context, hc HTTPHealthCheck) error {
	id := url.PathEscape(hc.URL)
	return firebase.Add(ctx, "checks_http", id, hc)
}

func AddTCPHealthCheck(ctx context.Context, hc TCPHealthCheck) error {
	return firebase.Add(ctx, "checks_tcp", hc.Ip, hc)
}

func DeleteHTTPHealthCheck(ctx context.Context, id string) error {
	id = url.PathEscape(id)
	return firebase.Delete(ctx, "checks_http", id)
}

func DeleteTCPHealthCheck(ctx context.Context, ip string) error {
	return firebase.Delete(ctx, "checks_tcp", ip)
}

func UpdateHTTPHealthCheck(ctx context.Context, hc HTTPHealthCheck) error {
	id := url.PathEscape(hc.URL)
	return firebase.Update(ctx, "checks_http", id, hc)
}

func UpdateTCPHealthCheck(ctx context.Context, hc TCPHealthCheck) error {
	return firebase.Update(ctx, "checks_tcp", hc.Ip, hc)
}
