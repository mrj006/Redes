package ipdb

import (
	"fmt"
	"net"
)

type IP2City struct {
	IP      string `json:"ip"` // Can't use net.IP as IPv4 is stored as 16 bytes mapped as IPv6
	Country string `json:"country"`
	Code    string `json:"code"`
}

type MMDBCity struct {
	City         city          `maxminddb:"city"`
	Continent    continent     `maxminddb:"continent"`
	Country      country       `maxminddb:"country"`
	Location     location      `maxminddb:"location"`
	Subdivisions []subdivision `maxminddb:"subdivisions"`
}

type city struct {
	Names map[string]string `maxminddb:"names"`
}

type continent struct {
	Code      string            `maxminddb:"code"`
	GeonameID uint32            `maxminddb:"geoname_id"`
	Names     map[string]string `maxminddb:"names"`
}

type country struct {
	GeonameID         uint32            `maxminddb:"geoname_id"`
	IsInEuropeanUnion bool              `maxminddb:"is_in_european_union"`
	IsoCode           string            `maxminddb:"iso_code"`
	Names             map[string]string `maxminddb:"names"`
}

type location struct {
	Longitude float64 `maxminddb:"longitude"`
	Latitude  float64 `maxminddb:"latitude"`
}

type subdivision struct {
	Names map[string]string `maxminddb:"names"`
}

func (c IP2City) Validate() error {
	parsedIP := net.ParseIP(c.IP)

	if parsedIP == nil {
		return fmt.Errorf("invalid IP address: %s", c.IP)
	}

	return nil
}
