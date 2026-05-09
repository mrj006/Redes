use envie::Envie;

pub struct Env {
    default_values: Envie
}

impl Env {
    pub fn new() -> Self {
        // We panic if the default values can't be loaded
        let default_values = Envie::load().unwrap();

        Self { default_values }
    }

    pub fn get(&self, key: &str) -> Option<String> {
        std::env::var(key).ok().or_else(|| self.default_values.get(key))
    }
}
