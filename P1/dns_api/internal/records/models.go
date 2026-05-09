package records

import (
	"fmt"
)

// Limiting supported records types. Other shall be fwd' to external server
type standardRecordType string

const (
	A    standardRecordType = "A"
	AAAA standardRecordType = "AAAA"
)

func (srt standardRecordType) Validate() error {
	switch srt {
	case A, AAAA:
		return nil
	default:
		return fmt.Errorf("unsupported record type: %s", srt)
	}
}

type customType string

const (
	Regular   customType = "Regular"
	RoundTrip customType = "RoundTrip"
	Weight    customType = "Weight"
	Geo       customType = "Geo"
)

func (ct customType) String() string {
	return string(ct)
}

func (ct customType) Validate() error {
	switch ct {
	case Regular, RoundTrip, Weight, Geo:
		return nil
	default:
		return fmt.Errorf("unsupported custom record type: %s", ct)
	}
}

type RoundTripData struct {
	Country string `json:"country"`
	Latency uint32 `json:"latency"`
}

type CustomDataValue struct {
	Regular   uint32          `json:"regular"`
	RoundTrip []RoundTripData `json:"round_trip"`
	Weight    uint32          `json:"weight"`
	Geo       string          `json:"geo"`
}

type CustomData struct {
	Data    string          `json:"data"`
	Values  CustomDataValue `json:"values"` // uint32 for Regular/RoundTrip/Weight, string for Geo
	Healthy bool            `json:"healthy"`
}

type Record struct {
	Name   string             `json:"name"`
	TTL    uint32             `json:"ttl"`
	Class  uint16             `json:"class"`
	Type   standardRecordType `json:"rtype"`
	Data   []CustomData       `json:"data"`
	Custom customType         `json:"ctype"`
}

func (r *Record) Validate() error {
	if err := r.Type.Validate(); err != nil {
		return err
	}

	if err := r.Custom.Validate(); err != nil {
		return err
	}

	for _, cd := range r.Data {
		if cd.Data == "" {
			return fmt.Errorf("data field cannot be empty")
		}

		switch r.Custom {
		case RoundTrip:
			if !(len(cd.Values.RoundTrip) != 0 && cd.Values.RoundTrip != nil) {
				return fmt.Errorf("missing value for custom record type %s: expected []RoundTripData", r.Custom)
			}
		case Weight:
			if !(cd.Values.Weight != 0) {
				return fmt.Errorf("missing value for custom record type %s: expected uint32", r.Custom)
			}
		case Geo:
			if cd.Values.Geo == "" {
				return fmt.Errorf("missing value for custom record type %s: expected string", r.Custom)
			}
		default:
			return fmt.Errorf("unsupported custom record type: %s", r.Custom)
		}
	}

	return nil
}
