# Guía de Configuración del Entorno Local

Esta guía explica cómo preparar el entorno local para ejecutar el proyecto IC7602 en Kubernetes usando Helm.

---

## Prerrequisitos

Antes de comenzar, asegúrese de contar con lo siguiente:

- Sistema operativo: Windows 10/11 con WSL2 habilitado
- Acceso a Internet para descargar herramientas e imágenes Docker
- Cuenta en [GitHub](https://github.com) con acceso al repositorio del proyecto

---

## 1. Instalar Docker Desktop

1. Descargar Docker Desktop desde [https://www.docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop).
2. Ejecutar el instalador y seguir los pasos en pantalla.
3. Al finalizar, abrir Docker Desktop y esperar a que el servicio inicie (ícono en la barra de tareas en verde).

---

## 2. Habilitar Kubernetes en Docker Desktop

1. Abrir Docker Desktop.
2. Ir a **Settings** (ícono de engranaje en la esquina superior derecha).
3. Seleccionar la sección **Kubernetes**.
4. Marcar la casilla **Enable Kubernetes**.
5. Hacer clic en **Apply & Restart**.
6. Esperar a que el clúster inicie. El ícono de Kubernetes en la esquina inferior izquierda de Docker Desktop debe volverse verde.

> Si el clúster se queda atascado iniciando, ir a **Settings → Troubleshoot** y hacer clic en **Reset Kubernetes Cluster**.

---

## 3. Verificar kubectl

`kubectl` se instala automáticamente junto con Docker Desktop. Para verificar que está configurado correctamente, abrir una terminal de WSL2 y ejecutar:

```bash
kubectl get nodes
```

La salida esperada es similar a:

```
NAME             STATUS   ROLES           AGE   VERSION
docker-desktop   Ready    control-plane   10m   v1.34.1
```

El nodo debe aparecer con estado `Ready`.

---

## 4. Instalar Helm

Helm es la herramienta utilizada para automatizar el despliegue de todos los recursos de Kubernetes en este proyecto.

Ejecutar los siguientes comandos en la terminal de WSL2:

```bash
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
```

Verificar la instalación:

```bash
helm version
```

La salida debe mostrar la versión instalada, por ejemplo:

```
version.BuildInfo{Version:"v3.x.x", ...}
```

---

## 5. Clonar el Repositorio

```bash
git clone git@github-marroquin:IsraelHerreraC/2026-01-IC7602.git
cd 2026-01-IC7602
```

> Para que el clon funcione con SSH, se debe tener configurada una llave SSH asociada a la cuenta de GitHub con acceso al repositorio. Ver la sección de configuración SSH si es necesario.

---

## 6. Ejecutar el Proyecto con Helm

Desde la raíz del repositorio, ejecutar:

```bash
helm install ic7602 ./PO-chart
```

Verificar que los namespaces fueron creados:

```bash
kubectl get namespaces
```

La salida debe incluir:

```
NAME              STATUS   AGE
privado           Active   Xs
publico           Active   Xs
```

Para verificar todos los recursos desplegados:

```bash
kubectl get all -n publico
kubectl get all -n privado
```

---

## 7. Actualizar el Proyecto

Si se realizan cambios en el chart y se desea aplicarlos sin reinstalar:

```bash
helm upgrade ic7602 ./PO-chart
```

Para desinstalar completamente:

```bash
helm uninstall ic7602
```

---

## Herramientas Opcionales Recomendadas

| Herramienta | Uso |
|---|---|
| [MobaXterm](https://mobaxterm.mobatek.net/) | Acceder a pods de Kubernetes desde Windows |
| [Zoiper5](https://www.zoiper.com/) | Cliente SIP para probar extensiones de Asterisk |
| [curl](https://curl.se/) | Probar servicios HTTP desde terminal |
| [telnet](https://learn.microsoft.com/es-es/windows-server/administration/windows-commands/telnet) | Probar conectividad a nivel de red y transporte |
