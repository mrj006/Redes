pub mod country;
pub mod env;
pub mod record;

#[cfg(test)]
mod tests {
    use crate::models::record::*;

    use super::*;
    use std::fs;
    use std::io::Write;

    const ENV_PATH: &str = "./.env";

    fn rename(from: &str, to: &str) {
        match fs::exists(from) {
            Ok(true) => {
                fs::rename(from, to).unwrap();
            },
            Err(e) => panic!("Unable to check if file '{}' exists!\n{}", from, e),
            _ => {}
        }
    }

    #[test]
    // The new function will panic if it can't load the .env file
    fn env_new() {
        match fs::exists(ENV_PATH) {
            Ok(false) => {
                fs::File::create(ENV_PATH).unwrap();
            },
            Err(e) => panic!("Unable to check if .env file exists!\n{}", e),
            _ => {}
        }
        
        env::Env::new();
    }

    #[test]
    // We don't use #[should_panic] to confirm panic reason and complete the clean up
    fn env_new_missing() {
        let bak_path = format!("{}.bak", ENV_PATH);
        rename(ENV_PATH, &bak_path);

        let result = std::panic::catch_unwind(|| {
            env::Env::new();
        });

        assert!(result.is_err(), "Expected panic when .env file is missing!");

        // Clean up
        rename(&bak_path, ENV_PATH);
    }

    #[test]
    fn env_get() {
        let bak_path = format!("{}.bak", ENV_PATH);
        rename(ENV_PATH, &bak_path);

        let mut file = fs::OpenOptions::new()
            .write(true)
            .create(true) // Create the file if it doesn't exist
            .open(ENV_PATH)
            .unwrap();

        writeln!(file, "TEST_KEY=TEST_VALUE_FILE").unwrap();

        let env = env::Env::new();
        let value_file = env.get("TEST_KEY");

        unsafe { std::env::set_var("TEST_KEY", "TEST_VALUE_ENV") };
        let value_env = env.get("TEST_KEY");

        assert_eq!(value_file, Some("TEST_VALUE_FILE".to_string()));
        // The environment variable should take precedence over the file value
        assert_eq!(value_env, Some("TEST_VALUE_ENV".to_string()));

        // Clean up
        fs::remove_file(ENV_PATH).unwrap();
        rename(&bak_path, ENV_PATH);
    }

    #[test]
    fn record_new_regular() {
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
    }

    #[test]
    fn record_new_round_trip() {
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
                data: "1.1.1.1".to_string(),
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

        record.validate().unwrap();
    }

    #[test]
    fn record_new_weight() {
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

        record.validate().unwrap();
    }

    #[test]
    fn record_new_geo() {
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

        record.validate().unwrap();
    }
}
