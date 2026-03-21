# Proyecto Opcional — IC7602 Redes
## Semestre I 2026 — Instituto Tecnológico de Costa Rica

---

| Integrante | Carné |
|---|---|
| _Israel Antonio Herrera Campos_ | _2017080060_ |
| _Kendall Josué Piedra Navarro_ | _2023164712_ |
| _Raúl Sanabria Marroquín_ | _2020182835_ |
| _Jose Pablo Sequeira Chacón_ | _2019380131_ |


**Fecha:** Marzo 2026

---

## 1. Introducción

El Proyecto 0 del curso IC7602 consiste en desplegar un conjunto de servicios de red dentro de un clúster Kubernetes, automatizando su instalación mediante Helm. El proyecto simula un entorno de infraestructura real con separación de namespaces público/privado, enrutamiento de tráfico y un servidor VoIP.

**Objetivos generales:**
- Instalar y configurar servicios de red en un entorno containerizado
- Configurar el acceso a los servicios mediante Kubernetes (Ingress, NodePort)
- Automatizar el aprovisionamiento con Helm y kubectl
- Automatizar la instalación completa con Docker y Kubernetes

**Extra:** Implementación reproducible en AWS mediante Terraform, donde un script de `user_data` en el archivo de `main.tf` instala y configura todo automáticamente en una instancia EC2.

---

## 2. Prerrequisitos

### A. Ejecución Local (sin Terraform)

| Herramienta | Propósito |
|---|---|
| Docker Desktop | Motor de contenedores |
| kubectl | CLI de Kubernetes |
| Helm | Gestor de paquetes K8s |
| Kind | Clúster K8s local sobre Docker |
| Navegador web | Verificar Apache e Ingress |
| MicroSIP / Zoiper | Probar extensiones VoIP de Asterisk |

**Crear el clúster Kind con port mappings requeridos:**

```yaml
# kind-config.yaml
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
    extraPortMappings:
      - containerPort: 30080
        hostPort: 30080
        protocol: TCP
      - containerPort: 30880
        hostPort: 30880
        protocol: TCP
      - containerPort: 30881
        hostPort: 30881
        protocol: TCP
      - containerPort: 30560
        hostPort: 30560
        protocol: UDP
      - containerPort: 31000
        hostPort: 31000
        protocol: UDP
```

```bash
kind create cluster --config kind-config.yaml
```

### B. Ejecución en AWS con Terraform (extra)

| Herramienta | Propósito |
|---|---|
| Terraform CLI | Provisionar infraestructura en AWS |
| AWS CLI | Autenticación y configuración de cuenta |
| Cuenta AWS | Permisos sobre EC2, VPC y Security Groups |
| Navegador web | Verificar Apache e Ingress |
| MicroSIP / Zoiper | Probar extensiones VoIP de Asterisk |

**Configurar credenciales AWS:**
```bash
aws configure
# AWS Access Key ID, Secret Access Key, región (ej. us-east-1)
```

**Comandos Terraform:**
```bash
terraform init      # Inicializar providers y módulos
terraform plan      # Ver los recursos que se crearán
terraform apply     # Aprovisionar la infraestructura
terraform output public_ip   # Obtener la IP pública de la instancia EC2
terraform destroy   # Eliminar todos los recursos al finalizar
```

> El script de `user_data` instala Docker, Kind, kubectl, Helm y despliega el chart automáticamente en la instancia EC2. Esperar ~3-5 minutos tras `apply` para que la instalación complete.

---

## 3. Pasos para Ejecutar el Proyecto

### Escenario Local

```bash
# 1. Crear el clúster Kind
kind create cluster --config kind-config.yaml

# 2. Instalar el chart desde el registry OCI
helm install p0test oci://ghcr.io/mrj006/redes-p0:0.1.0

# 3. Verificar que todos los pods estén Running
kubectl get pods -A

# 4. Acceder a los servicios (ver URLs abajo)
```

### Escenario AWS (Terraform)

```bash
# 1. Inicializar Terraform
terraform init

# 2. Aprovisionar infraestructura
terraform apply -auto-approve

# 3. Esperar ~3-5 minutos

# 4. Obtener IP pública
terraform output public_ip

# 5. Acceder a los servicios con la IP obtenida
```

### URLs de Acceso

Reemplazar `<IP>` con `127.0.0.1` (local) o la IP pública de EC2 (AWS).

| Servicio | URL |
|---|---|
| Apache1 vía Ingress | `http://<IP>:30080/Apache1` |
| Apache2 vía Ingress | `http://<IP>:30080/Apache2` |
| Apache1 directo (NodePort) | `http://<IP>:30880` |
| Apache2 directo (NodePort) | `http://<IP>:30881` |
| SIP (Asterisk) | `sip:<extension>@<IP>:30560` |

---

## 4. Descripción de Componentes

### Apache Server 1 y 2

| Atributo | Apache1 | Apache2 |
|---|---|---|
| Imagen | `httpd:alpine` | `httpd:alpine` |
| Namespace | `private` | `private` |
| Tipo de servicio | ClusterIP | ClusterIP |
| Puerto interno | 8080 | 8081 |
| NodePort externo | 30880 | 30881 |

Cada servidor genera un `index.html` dinámico con el nombre del release Helm. Son accesibles externamente a través del Router (NodePorts 30880/30881) o mediante el Ingress Controller en las rutas `/Apache1` y `/Apache2`.

---

### Ingress Controller

| Atributo | Valor |
|---|---|
| Imagen | `registry.k8s.io/ingress-nginx/controller:v1.15.0` |
| Namespace | `public` |
| Tipo de servicio | LoadBalancer (NodePort 30080) |

**Reglas de enrutamiento:**

| Path | Backend |
|---|---|
| `/Apache1` | `apache1.private.svc.cluster.local:8080` |
| `/Apache2` | `apache2.private.svc.cluster.local:8081` |

- Usa `rewrite-target` para quitar el prefijo del path antes de enviarlo al backend.
- Los servicios puente `ingress-extra` son de tipo `ExternalName`, permitiendo al Ingress en namespace `public` resolver servicios en namespace `private`.

---

### Asterisk (FreePBX)

| Atributo | Valor |
|---|---|
| Imagen | `crazyquark/freepbx:15` |
| Namespace | `private` |
| Tipo de servicio | ClusterIP |

**Puertos:**

| Puerto | Protocolo | Propósito |
|---|---|---|
| 5060 | TCP/UDP | SIP / PJSIP |
| 5160 | TCP/UDP | PJSIP secundario |
| 80 | TCP | Web UI (FreePBX) |
| 31000–31100 | UDP | RTP (audio VoIP) |

Un init container detecta la IP pública del nodo en tiempo de inicio y genera `pjsip.transports.conf` dinámicamente para garantizar que Asterisk anuncie la IP correcta en los mensajes SIP.

**Extensiones configuradas:** 1001 y 1002
**Rango RTP:** 31000–31100

---

### Router

| Atributo | Valor |
|---|---|
| Imagen | `bgiddings/iptables:1.0` |
| Namespace | `public` |
| Tipo de servicio | NodePort |

Init containers resuelven las IPs DNS de los servicios destino antes de arrancar. Al iniciar, configura reglas `iptables` (DNAT + MASQUERADE + FORWARD) para redirigir tráfico externo a servicios del namespace `private`:

| Puerto externo | Protocolo | Destino interno |
|---|---|---|
| 30080 | TCP | Ingress Controller :80 |
| 30880 | TCP | apache1 :8080 |
| 30881 | TCP | apache2 :8081 |
| 30560 | UDP | asterisk :5060 |
| 31000–31100 | UDP | rango RTP de asterisk |

---

## 5. Pruebas

Las pruebas presentadas a continuación se realizaron mediante la implementación de Terraform y los recursos en AWS.  Primero, podemos observar la IP pública de la instancia EC2 siendo `3.94.22.152`.

![Instancia EC2](imagenes_pruebas/InstanciaEC2_AWS.jpeg)

### 5.1 Verificación de pods y servicios

Una vez que nos aseguramos de que la instancia EC2 está corriendo correctamente, se validan los pods y servicios creados. Para esto, se pueden utilizar los siguientes comandos: 

```bash
# Verificar que todos los pods estén corriendo
kubectl get pods --all-namespaces

# 4. Verificar los servicios creados
kubectl get services --all-namespaces
```
![Pods corriendo](imagenes_pruebas/PodsRunning_EC2.jpeg)

![Servicios corriendo](imagenes_pruebas/ServicesRunning_EC2_P1.jpeg)
![Servicios corriendo](imagenes_pruebas/ServicesRunning_EC2_P2.jpeg)

### 5.2 Prueba Apache vía Ingress

Para validar los servidores de Apache mediante el Ingress Controller, se utiliza la IP pública de la instancia EC2, junto con un buscador (Firefox, por ejemplo) y accedemos a las siguiente direcciones `http://3.94.22.152:30080/Apache1` y `http://3.94.22.152:30080/Apache2`.

![IngressController_Apache1](imagenes_pruebas/IngressController_Apache1.jpeg)

![IngressController_Apache2](imagenes_pruebas/IngressController_Apache2.jpeg)

### 5.3 Prueba Apache directo (NodePort)

Cuando se validan los servidores de Apache directamente, se utiliza de igual forma la IP pública de la instancia EC2, junto con un buscador y accedemos a las siguientes direcciones `http://3.94.22.152:30880` y `http://3.94.22.152:30881`.

![Apache1_Directo](imagenes_pruebas/PruebaDirecta_Apache1.jpeg)

![Apache2_Directo](imagenes_pruebas/PruebaDirecta_Apache2.jpeg)

### 5.4 Prueba VoIP con cliente SIP (MicroSIP)

Para realizar la prueba de voz con un cliente SIP, se utilizó MicroSIP.  Este es un cliente muy liviano que puede descargarse desde la siguiente URL oficial `https://www.microsip.org/downloads`.  Es importante realizar las pruebas con dos dispositivos (en nuestro caso se realizó de una laptop a una computadora de escritorio) para que cada uno tenga una extensión a la que se pueda llamar o llamar desde ella. Una vez instalado y abierto MicroSIP, damos clic en la flecha que se encuentra en la esquina superior derecha y luego en "Edit Account".  Aquí vamos a utilizar los siguientes valores, como se aprecian en las imágenes también:

```yaml
# Extensión 1001
accountName: Extension 1001
sipServer: 3.94.22.152:30560
username: 1001
domain: 3.94.22.152:30560
login: 1001
password: 0666
```
![Configuración Extensión 1001](imagenes_pruebas/ConfigExtension_1001.jpeg)

```yaml
# Extensión 1002
accountName: Extension 1002
sipServer: 3.94.22.152:30560
username: 1002
domain: 3.94.22.152:30560
login: 1002
password: 0999
```
![Configuración Extensión 1002](imagenes_pruebas/ConfigExtension_1002.jpeg)

Una vez finalizada la configuración, se procede a realizar una llamada de prueba.  Esta se efectuó desde la extensión 1001 hacia la 1002.

![Llamada de salida de 1001 a 1002](imagenes_pruebas/OutgoingCall_1001to1002.jpeg)

Podemos ver cómo aparece la llamada en la extensión 1002 y nos preparamos para contestar y mantener una conversación.

![Llamada entrante a la extensión 1002](imagenes_pruebas/IncomingCall_1001to1002.jpeg)

Una vez aceptada la llamada, podemos ver cómo se mantiene la llamada en ambos dispositivos y extensiones.  La llamada se da con normalidad hasta que se decide su terminación y se finaliza la prueba.

![Llamada en curso](imagenes_pruebas/OngoingCall_1001.jpeg)
![Llamada en curso](imagenes_pruebas/OngoingCall_1002.jpeg)

---

## 6. Recomendaciones

1. **Usar Helm desde el inicio:** Centraliza la configuración en `values.yaml` y elimina la necesidad de aplicar manifiestos manualmente.
2. **Separar namespaces público/privado:** Aisla los servicios internos del acceso externo y hace la arquitectura más segura y comprensible.
3. **Usar init containers para configuración dinámica:** Permiten resolver IPs, esperar dependencias y generar archivos de configuración antes de arrancar la aplicación principal.
4. **Configurar health probes:** `readinessProbe` y `livenessProbe` en todos los deployments evitan que el tráfico llegue a pods no listos.
5. **Publicar el Helm chart en un registry OCI:** Facilita la instalación con un solo comando (`helm install ... oci://...`) desde cualquier entorno.
6. **Documentar y minimizar NodePorts:** Registrar todos los puertos usados y abrir únicamente los necesarios en el Security Group de AWS para reducir la superficie de ataque.
7. **Usar ExternalName services para cruzar namespaces:** Permite que el Ingress en `public` resuelva servicios en `private` sin exponerlos directamente al exterior.
8. **Verificar el rango RTP antes del despliegue:** Los puertos RTP de Asterisk (31000–31100) deben estar libres y abiertos; conflictos en este rango impiden el audio en llamadas VoIP.
9. **Ejecutar `terraform destroy` al finalizar:** Eliminar todos los recursos AWS al terminar las pruebas evita costos inesperados en la cuenta.
10. **Monitorear el inicio del clúster en tiempo real:** `kubectl get pods -A -w` permite identificar rápidamente pods en `CrashLoopBackOff` o `Pending` durante el despliegue.

---

## 7. Conclusiones

1. Kubernetes permite separar servicios por namespaces con políticas de red claras, aplicando el principio de menor privilegio en infraestructura.
2. Helm reduce drásticamente el tiempo de despliegue y elimina errores manuales al parametrizar toda la configuración en un solo archivo.
3. Terraform permite reproducir la infraestructura en la nube de forma consistente y versionada, haciendo el entorno completamente reproducible.
4. `iptables` sigue siendo una herramienta poderosa y eficiente para routing y NAT en entornos containerizados, incluso dentro de Kubernetes.
5. FreePBX/Asterisk demuestra que servicios VoIP complejos pueden containerizarse exitosamente, aunque requieren configuración cuidadosa de puertos y transporte SIP.
6. Los init containers son esenciales para escenarios de configuración dinámica, especialmente cuando la IP o el entorno no se conocen en tiempo de construcción de la imagen.
7. La separación entre servicios públicos y privados mejora la seguridad y simplifica el razonamiento sobre el flujo de tráfico en el sistema.
8. El Ingress Controller centraliza el acceso HTTP, elimina la necesidad de exponer múltiples puertos y facilita la gestión de rutas y certificados TLS.
9. La integración de múltiples tecnologías (Docker, Kubernetes, Helm, Terraform) es viable con buena planificación de la arquitectura y separación clara de responsabilidades.
10. El proyecto evidencia cómo los conceptos fundamentales de redes (capas L3, L4 y L5) se aplican directamente en infraestructura moderna basada en contenedores y orquestación.
