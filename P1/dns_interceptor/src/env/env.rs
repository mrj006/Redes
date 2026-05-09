use std::io::Result;
use std::sync::{Arc, LazyLock};
use parking_lot::Mutex;

use crate::error::missingvar::MissingVarError;
use crate::models::env::Env;

static ENV: LazyLock<Arc<Mutex<Env>>> = LazyLock::new(|| build());

fn build() -> Arc<Mutex<Env>> {
    Arc::new(Mutex::new(Env::new()))
}

pub fn get_env(key: &str) -> Result<String> {
    let env = Arc::clone(&*ENV);
    let env = env.lock();
    
    match env.get(key) {
        Some(value) => Ok(value),
        None => Err(MissingVarError(key.to_string()).into()),
    }
}
