# Cheatsheet — DNS P1

## IPs confiables para health checks

### TCP (port 53) — DNS públicos
| IP | Proveedor |
|---|---|
| `1.1.1.1` | Cloudflare (primario) |
| `1.0.0.1` | Cloudflare (secundario) |
| `8.8.8.8` | Google DNS (primario) |
| `8.8.4.4` | Google DNS (secundario) |
| `9.9.9.9` | Quad9 (primario) |
| `149.112.112.112` | Quad9 (secundario) |
| `208.67.222.222` | OpenDNS (primario) |
| `208.67.220.220` | OpenDNS (secundario) |

### HTTP (port 80) — por dominio
| Dominio | IPs | Notas |
|---|---|---|
| `example.com` | `172.66.147.243`, `104.20.23.154`, `104.20.20.154` | Cloudflare Anycast, estables |
| `httpbin.org` | `34.197.4.100`, `54.211.60.7`, `44.199.179.5`, `52.23.23.127` | AWS, rotan frecuentemente |

---

## Verificar IPs actuales de un dominio

```bash
nslookup example.com
```
```bash
nslookup google.com
```
```bash
nslookup httpbin.org
```

---

## Cambiar el país de un CIDR en ip_to_country

El CIDR `172.18.0.0/16` es la red del bridge de Docker — es la IP de origen que ve el interceptor cuando haces nslookup desde WSL2.

**Cambiar a CR (Costa Rica):**
```bash
curl -s -X PUT http://localhost:30080/api/ip_to_country/10.244.0.0~16 -H "Content-Type: application/json" -d '{"country":"CR","lat":9.9281,"lon":-84.0907}'
curl -s -X PUT http://localhost:30080/api/ip_to_country/172.18.0.0~16 -H "Content-Type: application/json" -d '{"country":"CR","lat":9.93,"lon":-84.08}'
```

**Cambiar a US (Estados Unidos):**
```bash
curl -s -X PUT http://localhost:30080/api/ip_to_country/10.244.0.0~16 -H "Content-Type: application/json" -d '{"country":"US","lat":40.7128,"lon":-74.0060}'
curl -s -X PUT http://localhost:30080/api/ip_to_country/172.18.0.0~16 -H "Content-Type: application/json" -d '{"country":"US","lat":40.7128,"lon":-74.0060}'
```

**Cambiar a UK (Reino Unido):**
```bash
curl -s -X PUT http://localhost:30080/api/ip_to_country/172.18.0.0~16 -H "Content-Type: application/json" -d '{"country":"UK","lat":51.5074,"lon":-0.1278}'
```

**Cambiar a AR (Argentina, sin checker — prueba fallback global):**
```bash
curl -s -X PUT http://localhost:30080/api/ip_to_country/172.18.0.0~16 -H "Content-Type: application/json" -d '{"country":"AR","lat":-34.6037,"lon":-58.3816}'
```

**Ver todos los CIDRs registrados:**
```bash
curl -s http://localhost:30080/api/ip_to_country | python3 -m json.tool
```

---

## Gestión de records DNS

**Listar todos los records:**
```bash
curl -s http://localhost:30080/api/records | python3 -m json.tool
```

**Crear un nuevo record (POST):**
```bash
curl -s -X POST http://localhost:30080/api/records -H "Content-Type: application/json" -d '{"domain":"ejemplo.test.local","type":"round-trip","ips":["1.1.1.1","8.8.8.8"],"health_check":{"type":"tcp","port":53,"timeout":3000,"retries":3,"interval":30}}'
```

**Actualizar un record existente (PUT):**
```bash
curl -s -X PUT http://localhost:30080/api/records/ejemplo.test.local -H "Content-Type: application/json" -d '{"type":"round-trip","ips":["1.1.1.1","8.8.8.8"],"health_check":{"type":"tcp","port":53,"timeout":3000,"retries":3,"interval":30}}'
```

**Eliminar un record (DELETE):**
```bash
curl -s -X DELETE http://localhost:30080/api/records/ejemplo.test.local
```

### Tipos de record disponibles

**single** — una sola IP:
```bash
curl -s -X POST http://localhost:30080/api/records -H "Content-Type: application/json" -d '{"domain":"single.test.local","type":"single","ip":"1.1.1.1","health_check":{"type":"tcp","port":53,"timeout":3000,"retries":3,"interval":30}}'
```

**multi** — round-robin entre IPs:
```bash
curl -s -X POST http://localhost:30080/api/records -H "Content-Type: application/json" -d '{"domain":"multi.test.local","type":"multi","ips":["1.1.1.1","8.8.8.8","9.9.9.9"],"health_check":{"type":"tcp","port":53,"timeout":3000,"retries":3,"interval":30}}'
```

**weight** — IPs con peso:
```bash
curl -s -X POST http://localhost:30080/api/records -H "Content-Type: application/json" -d '{"domain":"weight.test.local","type":"weight","weighted_ips":[{"ip":"1.1.1.1","weight":70},{"ip":"8.8.8.8","weight":30}],"health_check":{"type":"tcp","port":53,"timeout":3000,"retries":3,"interval":30}}'
```

**geo** — IP por país del cliente:
```bash
curl -s -X POST http://localhost:30080/api/records -H "Content-Type: application/json" -d '{"domain":"geo.test.local","type":"geo","geo_ips":[{"country":"CR","ips":["1.1.1.1"]},{"country":"US","ips":["8.8.8.8"]},{"country":"default","ips":["9.9.9.9"]}],"health_check":{"type":"tcp","port":53,"timeout":3000,"retries":3,"interval":30}}'
```

**round-trip** — IP con menor latencia según el checker más cercano al cliente:
```bash
curl -s -X POST http://localhost:30080/api/records -H "Content-Type: application/json" -d '{"domain":"roundtrip.test.local","type":"round-trip","ips":["1.1.1.1","8.8.8.8"],"health_check":{"type":"tcp","port":53,"timeout":3000,"retries":3,"interval":30}}'
```

**round-trip con HTTP:**
```bash
curl -s -X POST http://localhost:30080/api/records -H "Content-Type: application/json" -d '{"domain":"roundtrip.test.local","type":"round-trip","ips":["172.66.147.243","104.20.23.154"],"health_check":{"type":"http","port":80,"path":"/","timeout":5000,"retries":3,"interval":30,"expected_codes":[200,301,302],"host":"example.com"}}'
```

---

## Verificar salud de una IP

```bash
curl http://localhost:30080/api/ip_health?ip=1.1.1.1
```

---

## Consultar un dominio vía DNS

```bash
nslookup -port=30053 roundtrip.test.local $(kubectl get nodes -o jsonpath='{.items[0].status.addresses[0].address}')
```
