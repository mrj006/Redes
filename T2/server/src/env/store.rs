use parking_lot::Mutex;
use std::fmt::Debug;
use std::io::Result;
use std::str::FromStr;
use std::sync::{Arc, LazyLock};

use crate::errors::generic_error;
use crate::errors::missing_var::MissingVarError;
use crate::models::env::Env;

/// Singleton with `Env` object that loads the `.env` file.
static ENV: LazyLock<Arc<Mutex<Env>>> = LazyLock::new(build);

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

pub fn parse_env<T>(var_name: &str) -> Result<T>
where
    T: FromStr,
{
    let raw = get_env(var_name)?;

    raw.parse::<T>()
        .map_err(|_| generic_error(format!("Invalid {} value! Found '{}'", var_name, raw)))
}

pub fn parse_env_or_default<T>(var_name: &str, default: T) -> T
where
    T: FromStr + Debug,
{
    match parse_env(var_name) {
        Ok(value) => value,
        Err(_) => default,
    }
}
