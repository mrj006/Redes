# Reporte de Investigación — P1: Sistema DNS con Capa de Aplicación

**Fecha:** 2026-04-16
**Investigado por:** Claude
**Entrega:** 1 de mayo de 2026 | Revisión virtual: 3 de mayo de 2026
**Valor:** 30% de la nota final

---

## Resumen del Proyecto

El P1 consiste en implementar un sistema DNS personalizado compuesto por 4 contenedores: un **DNS Interceptor** (C++, UDP/53), una **DNS API** (Go, REST/HTTPS), un **Health Checker** (C) y una **DNS UI** (React). Los registros DNS se almacenan en Supabase o Firebase, y el sistema soporta 5 tipos de registros propios (single, multi, weight, round-trip, geo). Todo debe estar automatizado con Helm/Docker. La ausencia de pruebas unitarias o automatización resulta en nota 0.

---

## Comportamiento Actual del Repositorio

El branch `Raul` actualmente solo contiene los PDFs del proyecto y documentos de P0 (`docs/`). El código del P0 vive en `main` bajo `P0/redes-p0/` con la siguiente estructura de subchart Helm:

```
P0/redes-p0/
├── Chart.yaml              # Parent chart con dependencies
├── values.yaml             # Configuración global
└── charts/
    ├── base/               # Namespaces (public, private)
    ├── apache-httpd/       # Deployment genérico nginx/apache
    ├── asterisk/           # VoIP con initContainer para IP pública
    ├── ingress-nginx/      # NGINX Ingress Controller completo
    ├── ingress-extra/      # Ingress rules + ExternalName services
    └── router/             # iptables DNAT con initContainers DNS
```

También existe Terraform en `P0/terraform/` para despliegue en AWS EC2.

---

## Componentes del P1 y sus Requisitos

### DNS Interceptor (C++, UDP/53)
- Recibe paquetes DNS binarios en UDP/53
- Parsea el header: extrae QR (bit 15) y OPCODE (bits 11-14)
- **Si QR=0 y OPCODE=0** (query estándar): extrae el dominio, consulta Firebase vía DNS API (`/api/exists`), y responde según tipo de registro
- **Cualquier otro paquete**: codifica en BASE64 y hace POST a `/api/dns_resolver`; decodifica la respuesta y la retorna al cliente
- Debe manejar concurrencia (hilos o I/O asíncrono en C++)
- Respuestas deben cumplir 100% RFC 1035 y RFC 2929 (compatibles con `nslookup` y `dig`)

### DNS API (Go, REST)
- Endpoint mínimo `/api/exists`: verifica si un dominio existe en Firebase
- Endpoint mínimo `/api/dns_resolver`: recibe paquete BASE64, decodifica, lo envía a DNS externo (8.8.8.8) vía UDP, codifica respuesta en BASE64 y retorna
- IP del DNS externo configurable por variable de entorno (no hardcodeada)
- Maneja concurrencia nativa con goroutines

### Health Checker (C)
- Lee registros de Firebase y hace health checks periódicos (TCP y HTTP)
- Marca cada IP como `healthy` o `unhealthy` por mayoría simple entre instancias
- Mide round-trip time y lo guarda en Firebase (para registros tipo round-trip)
- Cada instancia tiene ubicación geográfica simulada (latitud, longitud, país, ciudad)
- No debe superar ~30 peticiones por minuto por instancia
- Soporta basic auth en los health checks HTTP

### DNS UI (React)
- CRUD de registros DNS (single, multi, weight, round-trip, geo)
- Configuración de health checks por registro (tipo TCP o HTTP con timeout, retries, intervalo)
- CRUD de registros IP-to-Country

---

## Tipos de Registros DNS Personalizados

| Tipo | Lógica |
|------|--------|
| `single` | Una IP → retornar directamente |
| `multi` | Múltiples IPs → round-robin cíclico |
| `weight` | Múltiples IPs con peso → distribución probabilística |
| `round-trip` | Múltiples IPs → retornar la de menor latencia según Health Checker más cercano al cliente |
| `geo` | IPs por país → consultar IP-to-Country, retornar IP del país; si no existe → aleatoria |

En todos los tipos: si la IP está `unhealthy`, tratar como si no existiera y reenviar externamente.

---

## Qué Se Puede Reutilizar del P0

### Reutilizable directamente

| Componente P0 | Archivo | Aplicación en P1 |
|---|---|---|
| Estructura de subcharts Helm | `P0/redes-p0/Chart.yaml` | Misma arquitectura de parent chart con dependencies |
| Automatización de namespaces | `charts/base/templates/namespace.yaml` | Reutilizar para namespaces del P1 |
| Patrón de Deployment genérico | `charts/apache-httpd/templates/deployment.yaml` | Base para DNS API, Health Checker, DNS UI |
| Patrón initContainer DNS | `charts/router/templates/deployment.yaml` | Reutilizar para esperar que servicios estén listos |
| Terraform AWS | `P0/terraform/` | Reutilizar para levantar EC2 donde corra el P1 |
| `.helmignore` + `Chart.yaml` base | Cualquier subchart | Copiar y adaptar |

### Adaptable con cambios

| Componente P0 | Cambio necesario |
|---|---|
| Router (iptables) | En P1 no hay router de red, pero el patrón initContainer + wait-for-service es útil |
| Ingress NGINX | El P1 no requiere Ingress HTTP, pero si se despliega en K8s puede ser útil |
| values.yaml global | Adaptar estructura para los 4 nuevos servicios |

### No reutilizable

- `charts/asterisk/` — VoIP, irrelevante para P1
- `charts/ingress-extra/` — Routing HTTP específico de P0
- Todo código de aplicación (no había código de app en P0, solo configuración)

---

## Componentes Afectados / A Crear

```
P1/
├── dns-interceptor/        # NUEVO: C++ UDP server
│   ├── Dockerfile
│   ├── src/main.cpp
│   └── tests/
├── dns-api/                # NUEVO: Go REST API
│   ├── Dockerfile
│   ├── main.go
│   └── tests/
├── health-checker/         # NUEVO: C application
│   ├── Dockerfile
│   ├── src/main.c
│   └── tests/
├── dns-ui/                 # NUEVO: React app
│   ├── Dockerfile
│   └── src/
├── helm/                   # REUTILIZAR estructura de P0
│   ├── Chart.yaml
│   ├── values.yaml
│   └── charts/
│       ├── base/           # REUTILIZAR (namespaces)
│       ├── dns-interceptor/
│       ├── dns-api/
│       ├── health-checker/
│       └── dns-ui/
├── terraform/              # REUTILIZAR de P0 (ajustar security groups)
└── docs/                   # NUEVO: documentación en Markdown
```

---

## Riesgos y Consideraciones Técnicas

1. **Puerto 53 en Kubernetes**: CoreDNS ya ocupa el puerto 53. Correr el DNS Interceptor en K8s requiere configuración especial o usar un NodePort diferente. El A2 recomienda desarrollar y probar localmente primero con Docker Compose.
2. **systemd-resolved en Linux**: En el host de desarrollo, `systemd-resolved` puede ocupar el puerto 53 (stub en 127.0.0.53). Se debe deshabilitar o modificar al probar localmente.
3. **Concurrencia en C++**: El Interceptor debe usar hilos o I/O asíncrono para no bloquear el socket UDP mientras procesa una solicitud.
4. **Cumplimiento RFC**: Las respuestas del Interceptor deben ser binariamente correctas (12 bytes de header, labels codificados, campos QR=1 en respuesta). Un error en el formato hace que `nslookup` y `dig` fallen silenciosamente.
5. **Pruebas unitarias obligatorias**: La ausencia implica nota 0. Cada componente debe tener tests que verifiquen su lógica de forma aislada.
6. **Variables de entorno**: Ningún valor puede estar hardcodeado. URL de Firebase, IP del DNS externo, credenciales, todo debe entrar por env vars inyectadas desde Helm values.
7. **Base de datos IP-to-Country**: Debe estar precargada en Firebase. Es un dataset grande; hay que decidir el formato y el proceso de carga.

---

## Preguntas para el Equipo

- ¿Usamos Supabase o Firebase? ¿Alguien ya tiene credenciales de alguno de los dos?
- ¿Dividimos los 4 componentes entre miembros del equipo, o hay dependencias críticas que obligan coordinación primero?
- ¿Tenemos acceso a la cuenta de AWS del P0 para reutilizar la infraestructura Terraform?
- ¿El P1 se despliega en K8s (kind/EC2) o usamos Docker Compose para simplificar el problema del puerto 53?

## Preguntas para el Profesor / Producto

- ¿El tipo `round-trip` requiere múltiples instancias del Health Checker corriendo simultáneamente con distintas ubicaciones simuladas, o basta con una instancia con una ubicación fija?
- ¿La base de datos IP-to-Country debe ser cargada como parte de la automatización (init script en Helm) o se asume que ya está en Firebase al momento de la revisión?
- ¿El Health Checker debe correr como un Job de Kubernetes (periódico) o como un Deployment con loop interno?
- ¿"Pruebas unitarias" incluye tests de integración contra Firebase, o solo tests de la lógica de parsing/decisión?

---

## Checklist Antes de Implementar

- [ ] Decidir: Supabase vs Firebase (y obtener credenciales)
- [ ] Decidir: K8s (kind) vs Docker Compose como plataforma principal
- [ ] Copiar estructura base de Helm del P0 y adaptarla al P1
- [ ] Confirmar división de trabajo entre miembros del equipo
- [ ] Leer RFC 1035 sección 4 (formato de mensajes) y RFC 2929 (header flags)
- [ ] Diseñar el esquema de datos en Firebase (colecciones/tablas para registros DNS, health checks, IP-to-Country)
- [ ] Clarificar con el profesor los puntos ambiguos de round-trip y pruebas unitarias
