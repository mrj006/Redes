#include "record_selector.h"

std::string select_ip(DNSRecord& record, const ClientContext& ctx) {
    // TODO Task 4 & 5
    (void)ctx;
    return record.ip;
}
