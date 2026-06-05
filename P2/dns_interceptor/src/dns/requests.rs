use std::net::SocketAddr;
use std::sync::Arc;

use tokio::io;
use tokio::net::UdpSocket;
use trust_dns_proto::op::Message;
use trust_dns_proto::op::header::MessageType;

use crate::env::env::get_env;
use crate::error::log_info;

use super::*;

pub async fn handle_dns_request(data: Vec<u8>, src: SocketAddr, socket: Arc<UdpSocket>) -> io::Result<()> {
    let mut msg = Message::from_vec(&data)?;
    let qr = msg.message_type() as u8;
    let opcode = msg.op_code() as u8;
    let name = msg.queries()[0].name().clone();

    // We assume only one query per request
    let query_type = msg.queries()[0].query_type().to_string();

    // Non-standard query or query type other than A or AAAA, forward query
    if !(qr == 0 && opcode == 0 && (query_type == "A" || query_type == "AAAA")) {
        log_info(format!("Query: {}, type: {}. Forwarded to API. Non-standard or non-A/AAAA record", name.to_string(), query_type));
        let res: Vec<u8> = forward_dns_request(data).await?;
        return socket.send_to(&res, src).await.map(|_| ());
    }

    //Standard query, check for record existence and get cache list
    let caches = match http_client::dns_get(&name.to_string()).await {
        Ok(caches) => caches,
        // If API call fails, forward the original query
        Err(e) => {
            log_info(format!("Query: {}, type: {}. Forwarded as API call failed: {}", name.to_string(), query_type, e));
            let res: Vec<u8> = forward_dns_request(data).await?;
            return socket.send_to(&res, src).await.map(|_| ());
        }
    };

    let ip = src.ip();
    let res = record_types::handle_record(caches, ip).await;

    let Some(res) = res else {
        log_info(format!("Query: {}, type: {}. Forwarded as record handling failed", name.to_string(), query_type));
        let res: Vec<u8> = forward_dns_request(data).await?;
        return socket.send_to(&res, src).await.map(|_| ());
    };

    let chosen_cache = res.clone();

    // La IP del cache puede no matchear el tipo de query: nslookup manda A y
    // AAAA, y una IP IPv4 no entra en un record AAAA. Antes hacia
    // res.parse().unwrap() y paniqueaba en ese caso. Ahora:
    //   - si la IP parsea al tipo pedido -> se agrega el answer
    //   - si no (ej. cache IPv4 con query AAAA) -> NOERROR sin answer
    //     (el dominio existe pero no tiene ese tipo de record; el cliente
    //      cae al A). Nunca paniquea ni reenvia un dominio gestionado.
    let rdata = match query_type.as_str() {
        "A" => res.parse().ok().map(trust_dns_proto::rr::RData::A),
        _ => res.parse().ok().map(trust_dns_proto::rr::RData::AAAA),
    };

    if let Some(rdata) = rdata {
        let ttl: u32 = get_env("TTL")?.parse().unwrap_or(300);
        let record = trust_dns_proto::rr::Record::from_rdata(name.clone(), ttl, rdata);
        msg.add_answer(record);
    }

    msg.set_message_type(MessageType::Response);
    let res = msg.to_vec()?;

    log_info(format!(
        "Query: {}, type: {} from client {} -> cache {}. Responded locally.",
        name.to_string(), query_type, ip, chosen_cache
    ));
    socket.send_to(&res, src).await.map(|_| ())
}

async fn forward_dns_request(data: Vec<u8>) -> io::Result<Vec<u8>> {
    let remote_dns = get_env("REMOTE_DNS_SERVER")?;
    let remote_dns: SocketAddr = format!("{}", remote_dns).parse().map_err(|e| io::Error::new(io::ErrorKind::InvalidInput, e))?;
    // Bind a 0.0.0.0 (no loopback) para que el kernel elija la interfaz de
    // egreso real; con 127.0.0.1 el socket no alcanza un resolver externo.
    let socket = UdpSocket::bind("0.0.0.0:0").await?;

    // connect() fija el peer: el kernel descarta cualquier datagrama que no
    // venga de remote_dns, bloqueando respuestas DNS spoofeadas off-path.
    socket.connect(remote_dns).await?;
    socket.send(&data).await?;

    let mut buf = [0; 1024];
    let amt = socket.recv(&mut buf).await?;
    Ok(buf[..amt].to_vec())
}