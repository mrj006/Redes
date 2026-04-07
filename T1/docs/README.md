# Autrum — Guia de Instalacion y Uso

## Lenguaje de Implementacion y Stack Tecnologico

- **Lenguaje:** C++17 (GCC 12+ / Clang 15+)
- **Backend:** Crow v1.2.0 (HTTP + WebSocket), FFTW3 (FFT de precision simple), libsndfile (lectura de archivos WAV)
- **Frontend:** JavaScript vanilla, Chart.js con plugin de zoom, Web Audio API (captura de microfono y reproduccion de audio)
- **Contenedorizacion:** Docker (imagen debian:bookworm-slim, build multi-etapa), Helm 3, Kubernetes

## Requisitos Previos

- Docker Desktop con Kubernetes habilitado (Settings → Kubernetes → Enable Kubernetes), o minikube/kind
- kubectl
- Helm 3+

## Construccion de la Imagen Docker

Las dependencias Crow y Catch2 estan incluidas localmente en la carpeta `vendor/` — no se requiere acceso a internet durante el build.

```bash
docker build -t autrum:latest .
```

El tiempo de construccion inicial puede tomar varios minutos.

## Despliegue con Helm

```bash
helm install autrum ./helm/autrum
kubectl get pods          # esperar estado Running
kubectl get svc autrum    # anotar el NodePort asignado
```

Abrir el navegador en `http://localhost:30081`.

Si el puerto 30081 ya esta en uso en el cluster, editar `helm/autrum/values.yaml` y cambiar el valor de `nodePort` a un puerto disponible en el rango 30000-32767, luego reinstalar.

Para desinstalar:

```bash
helm uninstall autrum
```

## Uso del Analizador

El Analizador captura audio desde el microfono del navegador o procesa archivos WAV cargados por el usuario.

**Captura desde microfono:**
1. Abrir la pestana "Analizador" en el navegador.
2. Hacer clic en "Iniciar" — el navegador solicitara permiso de microfono.
3. Las graficas de dominio del tiempo y de frecuencia se actualizan en tiempo real.
4. Hacer clic en "Detener" para pausar la grabacion; "Continuar" para reanudar.
5. Hacer clic en "Finalizar" para guardar el archivo `.atm` y descargarlo.

**Procesamiento de archivo WAV:**
1. Usar el boton "Subir WAV" para seleccionar un archivo `.wav` local.
2. El backend procesa el archivo completo y las graficas muestran el espectro.

## Uso del Reproductor

1. Abrir la pestana "Reproductor".
2. Seleccionar un archivo `.atm` con el boton "Cargar .atm".
3. Hacer clic en "Reproducir" — el audio se reproduce por los altavoces del navegador y las graficas se actualizan en sincronizacion.
4. Controles disponibles: Pausar, Reanudar, Detener.
5. Zoom en las graficas: usar la rueda del raton sobre cualquier grafica para ampliar o reducir el eje X.

## Uso del Comparador

1. Abrir la pestana "Comparador".
2. Cargar el archivo `.atm` de referencia con "Cargar referencia .atm".
3. Hacer clic en "Iniciar comparacion" — el navegador solicitara permiso de microfono.
4. Pronunciar la palabra o sonido que desea comparar.
5. El sistema muestra el nivel de confianza (0-100%) y el timestamp de mejor coincidencia.
6. Hacer clic en "Reproducir desde coincidencia" para iniciar la reproduccion del archivo de referencia desde el punto de mayor similitud.

## Conclusiones y Recomendaciones

*Esta seccion debe completarse por el equipo al finalizar la implementacion y el analisis de espectros.*

Las principales conclusiones deben abordar:
- Diferencias observadas en los espectros de voz de los integrantes del equipo.
- Precision del algoritmo de comparacion por armonicos y potencia.
- Limitaciones del sistema en condiciones de ruido ambiental.
- Recomendaciones para mejorar la precision de la comparacion.
