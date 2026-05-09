use std::collections::HashMap;
use std::net::IpAddr;

use base64::{engine::general_purpose, Engine as _};
use reqwest::Client;
use serde::Deserialize;
use tokio::io;

use crate::env::env::get_env;
use crate::models::record::Record;

async fn http_connect<T: for<'de> Deserialize<'de>>(endpoint: &String, query: &String, data: &String) -> io::Result<T> {
    let client = Client::new();
    let res = client.get(endpoint)
        .query(&[(query, data)])
        .send()
        .await
        .map_err(|e| io::Error::new(io::ErrorKind::Other, e))?;

    match res.status().as_u16() {
      200 => {
          let body = res.text().await.map_err(|e| io::Error::new(io::ErrorKind::Other, e))?;
          let body = serde_json::from_str::<T>(&body).map_err(|e| io::Error::new(io::ErrorKind::Other, e))?;
          Ok(body)
      },
      status => {
          let body = res.text().await.unwrap_or_else(|_| "Failed to read response body".to_string());
          Err(io::Error::new(io::ErrorKind::Other, format!("API returned non-200 status code: {}. Body: {}", status, body)))
      },
    }
}

pub async fn dns_get(domain: &String) -> io::Result<Record> {
    let api_host = get_env("DNS_API")?;
    let api_endpoint = get_env("DNS_EXISTS_ENDPOINT")?;
    let api_endpoint = format!("{}{}", api_host, api_endpoint);

    let res = http_connect::<Record>(&api_endpoint, &"name".to_string(), domain).await?;
    
    Ok(res)
}

pub async fn forward_base64(data: &[u8]) -> io::Result<Vec<u8>> {
    let api_host = get_env("DNS_API")?;
    let api_endpoint = get_env("DNS_RESOLVER_ENDPOINT")?;
    let api_endpoint = format!("{}{}", api_host, api_endpoint);

    let data = general_purpose::STANDARD.encode(&data);
    let res = http_connect::<HashMap<String, String>>(&api_endpoint, &"query".to_string(), &data).await?;
    let res = general_purpose::STANDARD.decode(&res["response"]).map_err(|e| io::Error::new(io::ErrorKind::Other, e))?;
    
    Ok(res)
}

pub async fn get_ip_country_code(ip: IpAddr) -> io::Result<String> {
    let api_host = get_env("DNS_API")?;
    let api_endpoint = get_env("IP_COUNTRY_ENDPOINT")?;
    let api_endpoint = format!("{}{}", api_host, api_endpoint);

    let res = http_connect::<HashMap<String, String>>(&api_endpoint, &"ip".to_string(), &ip.to_string()).await?;
    Ok(res["response"].clone())
}