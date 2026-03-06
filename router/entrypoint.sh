#!/bin/bash
set -e

log() {
    echo "[router] $1"
}

resolve_service_ip() {
    local hostname="$1"
    local resolved_ip
    resolved_ip=$(getent hosts "$hostname" | awk '{ print $1 }' | head -n1)
    if [ -z "$resolved_ip" ]; then
        log "ERROR: No se pudo resolver '$hostname'"
        exit 1
    fi
    echo "$resolved_ip"
}

enable_ip_forwarding() {
    sysctl -w net.ipv4.ip_forward=1
    log "IP forwarding habilitado"
}

apply_iptables_rules() {
    local apache1_ip
    local apache2_ip
    local asterisk_ip
    local ingress_ip

    log "Resolviendo IPs de servicios..."
    apache1_ip=$(resolve_service_ip "${APACHE1_HOST}")
    apache2_ip=$(resolve_service_ip "${APACHE2_HOST}")
    asterisk_ip=$(resolve_service_ip "${ASTERISK_HOST}")
    ingress_ip=$(resolve_service_ip "${INGRESS_HOST}")

    log "Apache1:  ${apache1_ip}:80"
    log "Apache2:  ${apache2_ip}:80"
    log "Asterisk: ${asterisk_ip}:5060"
    log "Ingress:  ${ingress_ip}:80"

    log "Aplicando reglas iptables..."

    # TCP 8080 → Apache1 :80
    iptables -t nat -A PREROUTING -p tcp --dport 8080 -j DNAT --to-destination "${apache1_ip}:80"

    # TCP 8081 → Apache2 :80
    iptables -t nat -A PREROUTING -p tcp --dport 8081 -j DNAT --to-destination "${apache2_ip}:80"

    # TCP 5601 → Asterisk :5060
    iptables -t nat -A PREROUTING -p tcp --dport 5601 -j DNAT --to-destination "${asterisk_ip}:5060"

    # UDP 5601 → Asterisk :5060
    iptables -t nat -A PREROUTING -p udp --dport 5601 -j DNAT --to-destination "${asterisk_ip}:5060"

    # TCP 80 → Ingress Controller :80
    iptables -t nat -A PREROUTING -p tcp --dport 80 -j DNAT --to-destination "${ingress_ip}:80"

    # MASQUERADE para que los paquetes reenviados tengan IP de salida correcta
    iptables -t nat -A POSTROUTING -j MASQUERADE

    # Permitir tráfico FORWARD
    iptables -A FORWARD -j ACCEPT

    log "Reglas iptables aplicadas correctamente"
}

enable_ip_forwarding
apply_iptables_rules

log "Router listo. Manteniendo proceso activo..."
exec tail -f /dev/null
