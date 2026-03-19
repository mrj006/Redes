# Autrum — Especificacion de Diseno
**Fecha:** 2026-03-17
**Curso:** IC7602 — Redes, Primer Semestre 2026
**Fecha de entrega:** 2026-03-27 11:59 pm

---

## Contexto

Esta especificacion define la arquitectura de Autrum, un analizador de espectros de audio accesible desde el navegador, requerido por la Tarea Corta 1 del curso IC7602. La aplicacion debe ejecutarse de forma completamente automatizada mediante Helm (Kubernetes), por lo que una interfaz basada en navegador es la unica opcion viable: ningun toolkit de GUI nativo puede renderizar desde dentro de un contenedor sin configuracion compleja de reenvio de pantalla. El backend en C++ maneja todo el procesamiento de audio; el navegador maneja toda la interaccion con el usuario, la visualizacion y la entrada/salida de audio (captura de microfono y reproduccion).

---

## Lenguaje de Implementacion

**C++17** — seleccionado por el equipo. Python esta explicitamente prohibido por el enunciado.

**Compilador:** GCC 12+ o Clang 15+

**Bibliotecas de terceros:**
| Biblioteca | Proposito |
|---|---|
| FFTW3 | Calculo de la transformada de Fourier |
| libsndfile | Lectura y escritura de archivos WAV |
| Crow | Servidor HTTP y WebSocket en C++ |
| Chart.js (navegador) | Graficas en tiempo real, plugin de zoom |

---

## Arquitectura

**Enfoque:** Un unico binario C++ como backend mas un frontend en el navegador (JS vanilla + Chart.js), servido desde un contenedor Docker, desplegado mediante un unico Helm chart.

**Modelo de entrada/salida de audio:**
- Captura de microfono: Web Audio API del navegador → fragmentos PCM → WebSocket → backend C++ (procesamiento FFT)
- Reproduccion: backend C++ → fragmentos PCM por WebSocket → Web Audio API del navegador (AudioContext)
- No se requiere acceso a dispositivo de audio dentro del contenedor

**Flujo de datos:**

```
Microfono (Web Audio API del navegador) → WebSocket → backend C++ (FFT) → WebSocket → Navegador (graficas + reproduccion)
Subida de archivo WAV                   → HTTP POST  → backend C++ (FFT) → WebSocket → Navegador (graficas + reproduccion)
Archivo .atm                            → ATMFile    → backend C++        → WebSocket → Navegador (graficas + reproduccion)
```

---

## Formato del Archivo .atm

Formato binario, orden de bytes little-endian, sin dependencia de parser externo.

```
ENCABEZADO (tamano fijo)
  Magic:                "AUTRUM" (6 bytes)
  Version:              uint8
  Frecuencia de muestreo: uint32
  Canales:              uint8
  Total de muestras:    uint64
  Cantidad de tramas FFT: uint64
  Tamano de trama FFT:  uint32

DATOS DE AUDIO
  PCM crudo float32 — sample_count * channels * 4 bytes
  Little-endian

TRAMAS FFT (frame_count entradas)
  Timestamp:    float64 (segundos) — little-endian
  Magnitudes:   float32 * fft_frame_size — little-endian
```

---

## Modulos

### Nucleo (compartido)

| Clase | Responsabilidad |
|---|---|
| `FFTProcessor` | Envuelve FFTW3 — recibe tramas PCM, retorna espectro de magnitudes |
| `ATMFile` | Lee y escribe el formato binario `.atm` |
| `WebServer` | Servidor HTTP y WebSocket con Crow, sirve archivos estaticos del frontend |

---

### Analizador (30%)

Acepta streaming de microfono (PCM por WebSocket desde el navegador) o subida de archivo WAV (HTTP POST).

Transmite tramas `{time_domain: [...], fft: [...]}` al navegador en tiempo real. Controles de usuario: iniciar / detener / continuar / finalizar. Al finalizar, guarda el archivo `.atm` en disco y lo pone disponible para descarga.

**Endpoints REST:**
- `POST /analyze/start` — inicia la sesion de captura de microfono
- `POST /analyze/stop` — pausa la captura
- `POST /analyze/continue` — reanuda la captura
- `POST /analyze/finish` — finaliza, guarda el `.atm`, retorna URL de descarga
- `POST /analyze/upload` — sube un archivo WAV para analisis en batch

**WebSocket:** `/ws/analyzer`
- Entrante: fragmentos PCM float32 crudos desde el microfono del navegador
- Saliente: `{time_domain: float32[], fft: float32[], timestamp: float64}`

---

### Reproductor (10%)

Carga un archivo `.atm`. Transmite PCM de audio sincronizado mas tramas de graficas al navegador. El navegador reproduce el PCM mediante la Web Audio API y renderiza las graficas.

Controles de usuario: reproducir / pausar / reanudar / detener. Las graficas soportan zoom in/out mediante el plugin de zoom de Chart.js. Soporta salto a un timestamp arbitrario (requerido para la integracion con el Comparador).

**Endpoints REST:**
- `POST /player/load` — carga el archivo `.atm`, retorna duracion y metadatos
- `POST /player/play` — inicia reproduccion desde el principio
- `POST /player/pause` — pausa en la posicion actual
- `POST /player/resume` — reanuda desde la posicion pausada
- `POST /player/stop` — cancela y reinicia al inicio
- `POST /player/seek` — cuerpo: `{ timestamp: float }` — salta a una posicion (usado por el Comparador)

**WebSocket:** `/ws/player`
- Saliente: `{pcm: float32[], time_domain: float32[], fft: float32[], timestamp: float64}`
- El navegador decodifica el PCM mediante AudioContext y renderiza las graficas en sincronizacion

---

### Comparador (30%)

Carga un archivo `.atm` de referencia. Captura la voz del usuario desde el microfono del navegador por WebSocket. Ejecuta una comparacion en dos etapas contra la referencia:
1. Comparacion por armonicos — coincidencia de componentes de frecuencia dominantes
2. Comparacion por potencia — coincidencia de distribucion de potencia espectral global

Retorna el timestamp de mejor coincidencia y el nivel de confianza (0-100%). Activa automaticamente la reproduccion desde el punto de coincidencia mediante el flujo de seek del Reproductor.

**Endpoints REST:**
- `POST /comparator/load` — carga el `.atm` de referencia
- `POST /comparator/start` — inicia la captura de microfono para la comparacion
- `POST /comparator/play-from-match` — activa la reproduccion desde el timestamp coincidente (llama al seek del Reproductor internamente)
- `GET /comparator/result` — retorna `{ confidence: float, timestamp: float, status: "ready"|"processing" }`

**WebSocket:** `/ws/comparator`
- Entrante: fragmentos PCM float32 crudos desde el microfono durante la comparacion
- Saliente: `{ status: "processing"|"done", confidence: float, timestamp: float }`

**Flujo:**
```
1. POST /comparator/load  → backend carga el .atm de referencia
2. POST /comparator/start → backend comienza a recibir PCM del microfono via /ws/comparator
3. Navegador transmite PCM → backend ejecuta FFT → acumula tramas
4. Backend completa la comparacion → envia resultado via /ws/comparator
5. Frontend recibe resultado → muestra confianza + llama POST /player/seek
6. Reproductor transmite audio desde el timestamp → navegador reproduce + muestra graficas
```

---

## Estructura del Frontend

Aplicacion de pagina unica con tres pestanas (Analizador, Reproductor, Comparador). Sin framework — JS vanilla + Chart.js + Web Audio API.

```
index.html   — diseno de pestanas, controles por modulo
app.js       — cliente WebSocket, llamadas REST, renderizado de graficas Chart.js, Web Audio API
style.css    — estilos minimos
```

Cada pestana contiene:
- Dos graficas Chart.js una al lado de la otra (dominio del tiempo + dominio de la frecuencia)
- Controles especificos del modulo (botones, subida/descarga de archivos)
- Indicador de estado

**Uso de la Web Audio API:**
- Captura de microfono: `navigator.mediaDevices.getUserMedia` → `AudioWorklet` → fragmentos PCM → WebSocket
- Reproduccion: fragmentos PCM desde WebSocket → `AudioContext.decodeAudioData` → `AudioBufferSourceNode`

---

## Estructura del Proyecto

```
autrum/
├── CMakeLists.txt
├── Dockerfile
├── helm/
│   └── autrum/
│       ├── Chart.yaml
│       ├── values.yaml
│       └── templates/
│           ├── deployment.yaml
│           └── service.yaml
├── src/
│   ├── main.cpp
│   ├── core/
│   │   ├── fft_processor.cpp / fft_processor.h
│   │   └── atm_file.cpp / atm_file.h
│   ├── analyzer/
│   │   └── analyzer.cpp / analyzer.h
│   ├── player/
│   │   └── player.cpp / player.h
│   ├── comparator/
│   │   └── comparator.cpp / comparator.h
│   └── server/
│       └── web_server.cpp / web_server.h
├── frontend/
│   ├── index.html
│   ├── app.js
│   └── style.css
└── docs/
    ├── README.md
    └── analysis.md
```

---

## Despliegue

Un unico Helm chart despliega un pod:
- El contenedor expone el puerto 8080
- Servicio de Kubernetes de tipo NodePort
- No se requiere reenvio de dispositivo de audio — toda la entrada/salida de audio es gestionada por el navegador

```bash
helm install autrum ./helm/autrum
# Acceder en http://localhost:<NodePort>
```

---

## Entregables de Documentacion

### docs/README.md
Secciones requeridas:
- Lenguaje de implementacion y stack tecnologico (C++17, bibliotecas, stack del navegador)
- Requisitos previos y dependencias
- Como construir y ejecutar con Helm
- Como usar cada modulo (Analizador, Reproductor, Comparador)
- Conclusiones y recomendaciones

### docs/analysis.md
Maximo 4 paginas. Debe responder usando las graficas de Autrum y el libro Tanenbaum, Computer Networks (4ta ed.) — secciones sobre bases teoricas, transmision guiada y transmision inalambrica:
- Por que las voces de los integrantes son diferentes?
- Por que la comparacion de voces es tan poco exacta mediante armonicos?

---

## Lista de Verificacion de Evaluacion

| Rubro | Valor | Cubierto por |
|---|---|---|
| Autrum Analizador | 30% | Modulo Analizador |
| Autrum Comparador | 30% | Modulo Comparador |
| Autrum Reproductor | 10% | Modulo Reproductor |
| Documentacion | 10% | docs/README.md |
| Documento de preguntas | 20% | docs/analysis.md |

---

## Verificacion

1. `helm install autrum ./helm/autrum`
2. Abrir `http://localhost:<NodePort>` en el navegador
3. Analizador: iniciar captura de microfono, verificar que ambas graficas se actualizan en tiempo real, finalizar, descargar `.atm`
4. Analizador batch: subir archivo WAV, verificar que ambas graficas se renderizan
5. Reproductor: cargar `.atm`, reproducir, verificar sincronizacion de graficas con el audio, probar pausa/reanudar/detener, probar zoom
6. Comparador: cargar `.atm`, pronunciar la palabra coincidente, verificar que aparece el nivel de confianza, verificar que el audio reproduce desde el punto de coincidencia
7. Generar tonos de 400 Hz y 4000 Hz, cargar en el Analizador, verificar que el pico aparece en la frecuencia correcta en la grafica FFT
