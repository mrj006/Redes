use std::net::SocketAddr;
use std::sync::Arc;

use tokio::io;
use tokio::net::UdpSocket;
use trust_dns_proto::op::Message;
use trust_dns_proto::op::header::MessageType;

use crate::error::log_info;

use super::*;

pub async fn handle_dns_request(data: Vec<u8>, src: SocketAddr, socket: Arc<UdpSocket>) -> io::Result<()> {
    let mut msg = Message::from_vec(&data)?;
    let qr = msg.message_type() as u8;
    let opcode = msg.op_code() as u8;
    let name = msg.queries()[0].name().to_string();

    // We assume only one query per request
    let query_type = msg.queries()[0].query_type().to_string();

    // Non-standard query or query type other than A or AAAA, forward to API
    if !(qr == 0 && opcode == 0 && (query_type == "A" || query_type == "AAAA")) {
        let res: Vec<u8> = http_client::forward_base64(&data).await?;
        log_info(format!("Query: {}, type: {}. Forwarded to API. Non-standard or non-A/AAAA record", name, query_type));
        return socket.send_to(&res, src).await.map(|_| ());
    }

    //Standard query, check for existing records
    let record = match http_client::dns_get(&msg.queries()[0].name().to_string()).await {
        Ok(record) => record,
        // If API call fails, forward the original query
        Err(e) => {
            log_info(format!("Query: {}, type: {}. Forwarded as API call failed: {}", name, query_type, e));
            let res: Vec<u8> = http_client::forward_base64(&data).await?;
            return socket.send_to(&res, src).await.map(|_| ());
        }
    };

    let ip = src.ip();
    let res = record_types::handle_record(&record, ip).await;

    let Some(res) = res else {
        log_info(format!("Query: {}, type: {}. Forwarded as record handling failed", name, query_type));
        let res: Vec<u8> = http_client::forward_base64(&data).await?;
        return socket.send_to(&res, src).await.map(|_| ());
    };

    // Due to the previous logic, this match will handle only A or AAAA records
    let res = match query_type.as_str() {
        "A" => trust_dns_proto::rr::RData::A(res.parse().unwrap()),
        _ => trust_dns_proto::rr::RData::AAAA(res.parse().unwrap()),
    };

    let record = trust_dns_proto::rr::Record::from_rdata(record.name.parse().unwrap(), record.ttl, res);

    msg.add_answer(record);
    msg.set_message_type(MessageType::Response);
    let res = msg.to_vec()?;

    log_info(format!("Query: {}, type: {}. Responded locally.", name, query_type));
    socket.send_to(&res, src).await.map(|_| ())
}
