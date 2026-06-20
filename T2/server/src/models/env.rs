use envie::Envie;
use std::collections::HashMap;

pub struct Env {
    default_values: Envie,
}

impl Env {
    pub fn new() -> Self {
        let default_values = match Envie::load() {
            Ok(env) => env,
            Err(_) => {
                let new_map: HashMap<String, String> = HashMap::new();
                Envie { variables: new_map }
            }
        };

        Self { default_values }
    }

    pub fn get(&self, key: &str) -> Option<String> {
        std::env::var(key)
            .ok()
            .or_else(|| self.default_values.get(key))
    }
}
