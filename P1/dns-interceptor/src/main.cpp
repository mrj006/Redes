#include <cstdlib>
#include <cstdio>
#include "api_client.h"
#include "dns_packet.h"

int main() {
    const char* api_url = std::getenv("DNS_API_URL");
    if (!api_url) {
        fprintf(stderr, "DNS_API_URL no definido\n");
        return 1;
    }
    const char* port_str = std::getenv("INTERCEPTOR_PORT");
    int port = port_str ? std::atoi(port_str) : 53;

    fprintf(stdout, "dns-interceptor iniciando en puerto %d\n", port);
    fprintf(stdout, "DNS API: %s\n", api_url);

    // TODO Task 3: UDP socket loop
    return 0;
}
