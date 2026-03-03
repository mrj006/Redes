# IC7602 — Proyecto Opcional

Repositorio del Proyecto Opcional del curso IC7602 Redes, Primer Semestre 2026.
Tecnológico de Costa Rica — Escuela de Ingeniería en Computación.

---

## Descripción

Este proyecto despliega una infraestructura de red completa en Kubernetes utilizando Helm. Incluye un router con iptables, un Ingress Controller basado en nginx, dos servidores web y una central telefónica SIP con Asterisk/FreePBX.

---

## Diagrama de Arquitectura

```mermaid
flowchart TD
    Host["Host (localhost)"]

    subgraph publico["Namespace: publico"]
        Router["Router\n(Ubuntu + iptables)\nNodePort"]
        Ingress["Ingress Controller\n(nginx)\nNodePort"]
    end

    subgraph privado["Namespace: privado"]
        Apache1["Apache1\n(nginx)\nClusterIP :80"]
        Apache2["Apache2\n(nginx)\nClusterIP :80"]
        Asterisk["Asterisk\n(FreePBX)\nClusterIP :5060"]
    end

    Host -->|"TCP/UDP 5601"| Router
    Host -->|"TCP 8080"| Router
    Host -->|"TCP 8081"| Router
    Host -->|"TCP 80"| Router

    Router -->|"TCP/UDP → :5060"| Asterisk
    Router -->|"TCP → :80"| Apache1
    Router -->|"TCP → :80"| Apache2
    Router -->|"TCP → :80"| Ingress

    Ingress -->|"/Apache1"| Apache1
    Ingress -->|"/Apache2"| Apache2
```

---

## Estructura del Repositorio

```
.
├── PO-chart/               # Helm chart principal
│   ├── Chart.yaml
│   ├── values.yaml
│   └── templates/
│       ├── namespaces.yaml
│       ├── apache1-*.yaml
│       ├── apache2-*.yaml
│       ├── router-*.yaml
│       ├── ingress-controller-*.yaml
│       └── asterisk-*.yaml
└── docs/
    └── setup.md            # Guía de configuración del entorno
```

---

## Inicio Rápido

```bash
helm install ic7602 ./PO-chart
kubectl get namespaces
kubectl get all -n publico
kubectl get all -n privado
```

Para instrucciones detalladas ver [docs/setup.md](docs/setup.md).

---

## Evaluación

| Rubro | Valor |
|---|---|
| Documentación | 20% |
| Archivos de automatización Kubernetes | 20% |
| Apache Servers | 10% |
| Router | 10% |
| Ingress Controller | 15% |
| FreePBX / Asterisk | 25% |
