# Autrum — Guía de Instalación y Uso

## Lenguaje de Implementación y Stack Tecnológico

- **Lenguaje:** Go 1.25.5 y JavaScript
- **Backend:** Go como servidor de los archivos frontend (HTML, CSS, JS)
- **Frontend:** JavaScript vainilla, utilizando el WebAPI para el procesamiento y manejo de audio
- **Contenedorización:** Docker (desarrollo multi-arquitectura), Helm 4, Kubernetes

## Requisitos Previos

- Un cluster de Kubernetes disponible (Docker Desktop con Kubernetes, minikube, kind, k3d, etc)
- kubectl con acceso a dicho cluster
- Helm 3.8+
- Puerto TCP disponible (se utiliza el puerto 30080 por defecto)

## Despliegue

1. Instalar el Helm Chart en el cluster

```bash
helm install autrum oci://ghcr.io/mrj006/charts/autrum:0.1.0
```

1.a Si fuese necesario, cambiar el puerto

```bash
helm install autrum oci://ghcr.io/mrj006/charts/autrum:0.1.0 --set service.nodePort=<puerto>
```

2. Visitar la página con el puerto especificado. Si el nombre es distinto de _localhost_ (o su IP en su defecto), se debe correr el siguiente comando. Esto debido al bloqueo de acceso a hardware que la mayoría de navegadores ejerce en conexiones no seguras.

```bash
kubectl port-forward svc/autrum 8080:8080
```

3. Una vez completado el uso de la aplicación, puede proceder a eliminar la aplicación del cluster

```bash
helm uninstall autrum
```

<br/>
<br/>
<br/>

## Uso del Analizador

El Analizador captura audio desde el micrófono del navegador o procesa archivos WAV cargados por el usuario.

### Captura desde micrófono

1. Abrir la pestaña "Analizador" en el navegador.
2. Hacer clic en el botón de grabación (el navegador solicitara permiso de micrófono si no se ha dado antes).
3. Las gráficas de dominio del tiempo y de frecuencia se actualizan en tiempo real.
4. Hacer clic en el botón de pausa para pausar la grabación; el botón de play la reanuda.
5. Hacer clic en el botón de detener finalizar la grabación.
6. Hacer clic en el botón de "Exportar .atm" genera un archivo _.atm_ y lo descarga.

### Procesamiento de archivo WAV

1. Usar el botón "Subir WAV" para seleccionar un archivo `.wav` local.
2. Puede controlar la reproducción del archivo con los controles.
3. Detener la reproducción limita el análisis del archivo. Exportar el archivo con una detención manual solo exporta el audio y análisis hecho.

## Uso del Reproductor

1. Abrir la pestaña "Reproductor".
2. Seleccionar un archivo `.atm` con el botón "Cargar .atm".
3. Hacer clic en "Reproducir" — el audio se reproduce por los altavoces del navegador y las gráficas se actualizan en sincronización.
4. Controles disponibles: Pausar, Reanudar, Detener.
5. Zoom en las gráficas: usar los botones al final de la página para ampliar o reducir el eje X.

## Uso del Comparador

1. Abrir la pestaña "Comparador".
2. Cargar el archivo `.atm` de referencia con "Cargar .atm".
3. Hacer clic en el botón de grabación.
4. Pronunciar la palabra o sonido que desea comparar.
5. El sistema muestra el nivel de confianza (0-100%) y el timestamp de mejor coincidencia.
6. El sistema inicia la reproducción del archivo de referencia desde el punto de mayor similitud.
