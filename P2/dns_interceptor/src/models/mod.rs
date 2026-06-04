pub mod country;
pub mod env;

#[cfg(test)]
mod tests {

    use super::*;
    use std::fs;
    use std::io::Write;
use std::str::FromStr;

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
    fn countries_distance() {
        let country1 = country::Country {
            code: "US".to_string(),
            latitude: 38.0,
            longitude: -97.0,
        };

        let country2 = country::Country {
            code: "CA".to_string(),
            latitude: 56.1304,
            longitude: -106.3468,
        };

        let distance = country1.distance_to(&country2);
        let distance = distance.floor() as u64;
        assert!(distance == 2129969, "Distance was not calculated correctly! Got {}, expected 2129969", distance);
    }

    #[test]
    fn countries_closest() {
        let country1 = country::Country {
            code: "US".to_string(),
            latitude: 38.0,
            longitude: -97.0,
        };

        let country2 = country::Country {
            code: "CA".to_string(),
            latitude: 56.1304,
            longitude: -106.3468,
        };

        let country3 = country::Country {
            code: "MX".to_string(),
            latitude: 23.6345,
            longitude: -102.5528,
        };

        let countries = vec![country2.clone(), country3.clone()];
        let closest = country1.closest(&countries).unwrap();
        assert_eq!(closest, &country3, "Closest country was not identified correctly! Got {}, expected {}", closest.code, country3.code);
    }

    #[test]
    fn country_from_str() {
        let country_str = "US";
        let country = country::Country::from_str(country_str).unwrap();
        assert_eq!(country.code, "US");
        assert!((country.latitude.floor() - 38.0) < 0.01, "Latitude was not parsed correctly! Got {}, expected approximately 38.0", country.latitude);
        assert!((country.longitude.floor() - 97.0) < 0.01, "Longitude was not parsed correctly! Got {}, expected approximately -97.0", country.longitude);
    }
}
