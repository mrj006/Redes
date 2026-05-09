package records

import (
	"context"
	"dns_api/internal/firebase"
	"dns_api/internal/health_checks"
)

func GetRecords(ctx context.Context) ([]Record, error) {
	docs, err := firebase.GetAll(ctx, "records")

	if err != nil {
		return nil, err
	}

	var records []Record

	for _, doc := range docs {
		var record Record

		if err := doc.DataTo(&record); err != nil {
			return nil, err
		}

		records = append(records, record)
	}

	return records, nil
}

func GetRecord(ctx context.Context, domain string) (*Record, error) {
	doc, err := firebase.Get(ctx, "records", domain)

	if err != nil {
		return nil, err
	}

	var record Record

	if err := doc.DataTo(&record); err != nil {
		return nil, err
	}

	return &record, nil
}

func Search(ctx context.Context, filter *firebase.Filter) ([]Record, error) {
	docs, err := firebase.Search(ctx, "records", filter)

	if err != nil {
		return nil, err
	}

	var records []Record

	for _, doc := range docs {
		var record Record

		if err := doc.DataTo(&record); err != nil {
			return nil, err
		}

		records = append(records, record)
	}

	return records, nil
}

func AddRecord(ctx context.Context, record Record) error {
	return firebase.Add(ctx, "records", record.Name, record)
}

func UpdateRecord(ctx context.Context, recordID string, record Record) error {
	return firebase.Update(ctx, "records", recordID, record)
}

func DeleteRecord(ctx context.Context, recordID string) error {
	return firebase.Delete(ctx, "records", recordID)
}

func UpdateRecordHealth(ctx context.Context, hcResponse *health_checks.HealthCheckResponse) error {
	doc, err := GetRecord(ctx, hcResponse.Name)

	if err != nil {
		return err
	}

	for i, customData := range doc.Data {
		if customData.Data == hcResponse.IP {
			if doc.Custom == RoundTrip {
				rtdata := []RoundTripData{}
				for _, cd := range hcResponse.Results {
					rtdata = append(rtdata, RoundTripData{
						Country: cd.Country,
						Latency: cd.Latency,
					})
				}
				doc.Data[i].Values.RoundTrip = rtdata
			}
			doc.Data[i].Healthy = hcResponse.Healthy
			break
		}
	}

	return UpdateRecord(ctx, hcResponse.Name, *doc)
}
