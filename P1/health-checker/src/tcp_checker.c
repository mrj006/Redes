#include "tcp_checker.h"
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <stdio.h>
#include <string.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

static long elapsed_ms(struct timeval* start) {
    struct timeval end;
    gettimeofday(&end, NULL);
    return (end.tv_sec - start->tv_sec) * 1000L +
           (end.tv_usec - start->tv_usec) / 1000L;
}

CheckResult tcp_check(const char* host, int port, int timeout_ms) {
    CheckResult result = {false, -1};

    struct addrinfo hints;
    memset(&hints, 0, sizeof(hints));
    hints.ai_family   = AF_INET;
    hints.ai_socktype = SOCK_STREAM;

    char port_str[8];
    snprintf(port_str, sizeof(port_str), "%d", port);

    struct addrinfo* res = NULL;
    if (getaddrinfo(host, port_str, &hints, &res) != 0 || res == NULL)
        return result;

    int sockfd = socket(AF_INET, SOCK_STREAM, 0);
    if (sockfd < 0) { freeaddrinfo(res); return result; }

    /* Modo no-bloqueante para poder aplicar timeout */
    int flags = fcntl(sockfd, F_GETFL, 0);
    fcntl(sockfd, F_SETFL, flags | O_NONBLOCK);

    struct timeval start;
    gettimeofday(&start, NULL);

    connect(sockfd, res->ai_addr, res->ai_addrlen);
    freeaddrinfo(res);

    fd_set fds;
    FD_ZERO(&fds);
    FD_SET(sockfd, &fds);

    struct timeval tv;
    tv.tv_sec  = timeout_ms / 1000;
    tv.tv_usec = (timeout_ms % 1000) * 1000;

    int ready = select(sockfd + 1, NULL, &fds, NULL, &tv);
    if (ready > 0) {
        int error = 0;
        socklen_t len = sizeof(error);
        getsockopt(sockfd, SOL_SOCKET, SO_ERROR, &error, &len);
        if (error == 0) {
            result.reachable  = true;
            result.latency_ms = elapsed_ms(&start);
        }
    }

    close(sockfd);
    return result;
}
