use std::fmt::Debug;
use std::io::Result;
use std::str::FromStr;

use crate::error::{generic_error};
use crate::env::env::get_env;

pub fn parse_env<T>(var_name: &str) -> Result<T>
where T: FromStr {
    let raw = match get_env(var_name) {
        Ok(value) => value,
        Err(error) => return Err(error),
    };

    raw.parse::<T>().map_err(|_| {
        generic_error(format!("Invalid {} value! Found '{}'", var_name, raw))
    })
}

pub fn parse_env_or_default<T>(var_name: &str, default: T) -> T
where T: FromStr + Debug {
    let raw = match get_env(var_name) {
        Ok(value) => value,
        Err(_) => return default,
    };

    raw.parse::<T>().unwrap_or_else(|_| {
        default
    })
}
