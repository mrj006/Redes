#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <cerrno>
#include <thread>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <curl/curl.h>
#include "api_client.h"
#include "dns_packet.h"
#include "dns_parser.h"
#include "dns_builder.h"
#include "record_selector.h"

static const size_t kMaxUDPSize = 512;

static void handle_packet(
    int sockfd,
    std::vector<uint8_t> buf,
    sockaddr_in client_addr,
    APIClient& api)
{
    try {
        char client_ip[INET_ADDRSTRLEN];
        inet_ntop(AF_INET, &client_addr.sin_addr, client_ip, sizeof(client_ip));

        std::vector<uint8_t> response;

        if (is_standard_query(buf.data(), buf.size())) {
            DNSQuestion question = parse_question(buf.data(), buf.size());
            fprintf(stdout, "[query] %s dominio=%s\n", client_ip, question.domain.c_str());

            if (!question.domain.empty() && api.domain_exists(question.domain)) {
                auto record = api.get_dns_record(question.domain);
                if (record) {
                    ClientContext ctx{ client_ip, "" };
                    if (record->type == "geo" || record->type == "round-trip") {
                        ctx.country = api.ip_to_country(client_ip);
                        fprintf(stdout, "[%s] cliente %s → país=%s\n",
                                record->type.c_str(), client_ip, ctx.country.c_str());
                    }
                    std::string ip = select_ip(*record, ctx, &api);
                    if (!ip.empty() && api.ip_is_healthy(ip)) {
                        fprintf(stdout, "[local] %s → %s (tipo=%s)\n",
                                question.domain.c_str(), ip.c_str(), record->type.c_str());
                        response = build_a_response(buf.data(), buf.size(), ip);
                    }
                }
            }
        }

        if (response.empty()) {
            DNSQuestion question = parse_question(buf.data(), buf.size());
            fprintf(stdout, "[fwd]   %s → 8.8.8.8\n", question.domain.c_str());
            response = api.forward_dns_packet(buf);
        }

        if (response.empty()) {
            fprintf(stderr, "[error] sin respuesta para el cliente %s\n", client_ip);
            return;
        }

        sendto(sockfd, response.data(), response.size(), 0,
               reinterpret_cast<sockaddr*>(&client_addr), sizeof(client_addr));

    } catch (const std::exception& exception) {
        fprintf(stderr, "[error] handle_packet: %s\n", exception.what());
    }
}

int main() {
    const char* api_url = std::getenv("DNS_API_URL");
    if (!api_url) {
        fprintf(stderr, "DNS_API_URL no definido\n");
        return 1;
    }
    const char* port_str = std::getenv("INTERCEPTOR_PORT");
    int port = port_str ? std::atoi(port_str) : 53;

    setvbuf(stdout, nullptr, _IONBF, 0);
    setvbuf(stderr, nullptr, _IONBF, 0);

    curl_global_init(CURL_GLOBAL_DEFAULT);
    APIClient api(api_url);

    int sockfd = socket(AF_INET, SOCK_DGRAM, 0);
    if (sockfd < 0) {
        fprintf(stderr, "socket() error: %s\n", strerror(errno));
        return 1;
    }

    sockaddr_in server_addr{};
    server_addr.sin_family      = AF_INET;
    server_addr.sin_addr.s_addr = INADDR_ANY;
    server_addr.sin_port        = htons(static_cast<uint16_t>(port));

    if (bind(sockfd, reinterpret_cast<sockaddr*>(&server_addr), sizeof(server_addr)) < 0) {
        fprintf(stderr, "bind() puerto %d: %s\n", port, strerror(errno));
        return 1;
    }

    fprintf(stdout, "dns-interceptor escuchando en puerto %d\n", port);
    fprintf(stdout, "DNS API: %s\n", api_url);

    while (true) {
        std::vector<uint8_t> buf(kMaxUDPSize);
        sockaddr_in client_addr{};
        socklen_t client_len = sizeof(client_addr);

        ssize_t received = recvfrom(sockfd, buf.data(), buf.size(), 0,
                                    reinterpret_cast<sockaddr*>(&client_addr), &client_len);
        if (received <= 0) continue;

        buf.resize(static_cast<size_t>(received));

        std::thread([sockfd, buf = std::move(buf), client_addr, &api]() mutable {
            handle_packet(sockfd, std::move(buf), client_addr, api);
        }).detach();
    }

    curl_global_cleanup();
    return 0;
}
