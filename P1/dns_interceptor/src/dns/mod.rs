pub mod requests;
pub mod record_types;
pub mod http_client;

#[cfg(test)]
mod tests {
    use std::net::IpAddr;
    use std::net::Ipv4Addr;
    use crate::models::record::*;

    use super::*;
    
    #[tokio::test]
    async fn record_new_regular() {
        let name = "example.com";

        let data = vec![
            CustomData {
                data: "8.8.4.4".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: 0,
                    geo: "".to_string(),
                },
                healthy: true,
            },
            CustomData {
                data: "8.8.8.8".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: 0,
                    geo: "".to_string(),
                },
                healthy: true,
            },
            CustomData {
                data: "1.1.1.1".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: 0,
                    geo: "".to_string(),
                },
                healthy: true,
            }
        ];

        let record = Record {
            name: name.to_string(),
            record_type: StdRecordType::A,
            class: 1,
            ttl: 3600,
            data,
            custom_type: CustomType::Regular,
        };

        record.validate().unwrap();

        let res1 = record_types::handle_record(&record, IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1))).await.unwrap();
        let res2 = record_types::handle_record(&record, IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1))).await.unwrap();
        let res3 = record_types::handle_record(&record, IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1))).await.unwrap();

        assert_eq!(res1, "8.8.4.4");
        assert_eq!(res2, "8.8.8.8");
        assert_eq!(res3, "1.1.1.1");
    }

    #[tokio::test]
    async fn record_new_round_trip() {
        let data = vec![
            CustomData {
                data: "8.8.4.4".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![
                        RoundTripData {
                            country: "US".to_string(),
                            latency: 10,
                        },
                        RoundTripData {
                            country: "CA".to_string(),
                            latency: 20,
                        },
                    ],
                    weight: 0,
                    geo: "".to_string(),
                },
                healthy: true,
            },
            CustomData {
                data: "8.8.8.8".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![
                        RoundTripData {
                            country: "US".to_string(),
                            latency: 9,
                        },
                        RoundTripData {
                            country: "CA".to_string(),
                            latency: 19,
                        },
                    ],
                    weight: 0,
                    geo: "".to_string(),
                },
                healthy: true,
            },
            CustomData {
                data: "1.1.1.1".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![
                        RoundTripData {
                            country: "US".to_string(),
                            latency: 8,
                        },
                        RoundTripData {
                            country: "CA".to_string(),
                            latency: 18,
                        },
                    ],
                    weight: 0,
                    geo: "".to_string(),
                },
                healthy: true,
            }
        ];

        let record = Record {
            name: "example.com".to_string(),
            record_type: StdRecordType::A,
            class: 1,
            ttl: 3600,
            data,
            custom_type: CustomType::RoundTrip,
        };

        let selected = record_types::handle_record(&record, IpAddr::V4(Ipv4Addr::new(8, 8, 8, 8))).await.unwrap();

        assert_eq!(&selected, "1.1.1.1", "Expected record with lowest latency to be selected!");
    }

    #[tokio::test]
    async fn record_new_weight() {
        let weight_a = 5;
        let weight_b = 4;
        let weight_c = 3;

        let data = vec![
            CustomData {
                data: "8.8.4.4".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: weight_a,
                    geo: "".to_string(),
                },
                healthy: true,
            },
            CustomData {
                data: "8.8.8.8".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: weight_b,
                    geo: "".to_string(),
                },
                healthy: true,
            },
            CustomData {
                data: "1.1.1.1".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: weight_c,
                    geo: "".to_string(),
                },
                healthy: true,
            }
        ];

        let record = Record {
            name: "example.com".to_string(),
            record_type: StdRecordType::A,
            class: 1,
            ttl: 3600,
            data,
            custom_type: CustomType::Weight,
        };

        let mut results = [0,0,0];

        for _ in 0..(weight_a + weight_b + weight_c) * 100 {
            let selected = record_types::handle_record(&record, IpAddr::V4(Ipv4Addr::new(8, 8, 8, 8))).await.unwrap();

            match selected.as_str() {
                "8.8.4.4" => results[0] += 1,
                "8.8.8.8" => results[1] += 1,
                _ => results[2] += 1,
            }
        }

        assert!(results[0] > results[1] && results[1] > results[2], "Expected selection distribution to match weights!");
    }

    #[tokio::test]
    async fn record_new_geo() {
        let data = vec![
            CustomData {
                data: "8.8.4.4".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: 0,
                    geo: "CA".to_string(),
                },
                healthy: true,
            },
            CustomData {
                data: "8.8.8.8".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: 0,
                    geo: "US".to_string(),
                },
                healthy: true,
            },
            CustomData {
                data: "1.1.1.1".to_string(),
                values: CustomDataValue {
                    regular: 0,
                    round_trip: vec![],
                    weight: 0,
                    geo: "MX".to_string(),
                },
                healthy: true,
            }
        ];

        let record = Record {
            name: "example.com".to_string(),
            record_type: StdRecordType::A,
            class: 1,
            ttl: 3600,
            data,
            custom_type: CustomType::Geo,
        };

        let selected = record_types::handle_record(&record, IpAddr::V4(Ipv4Addr::new(8, 8, 8, 8))).await.unwrap();

        assert_eq!(selected.as_str(), "8.8.8.8", "Expected record matching client location to be selected!");
    }

}