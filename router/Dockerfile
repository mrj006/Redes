FROM ubuntu:22.04

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        iptables \
        iproute2 \
        dnsutils \
        procps && \
    rm -rf /var/lib/apt/lists/*

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENV APACHE1_HOST="apache1-svc.privado.svc.cluster.local" \
    APACHE2_HOST="apache2-svc.privado.svc.cluster.local" \
    ASTERISK_HOST="asterisk-svc.privado.svc.cluster.local" \
    INGRESS_HOST="ingress-controller-svc.publico.svc.cluster.local"

ENTRYPOINT ["/entrypoint.sh"]
