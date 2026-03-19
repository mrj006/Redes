# Tarea Corta 1 - IC7602 Redes
**Curso:** Bases de Datos II (IC 4302) — Tecnológico de Costa Rica
**Semestre:** Primer Semestre 2026
**Fecha de entrega:** Viernes 27 de marzo de 2026 antes de las 11:59 pm
**Valor:** 10% de la nota final
**Grupos:** Individual o máximo 5 personas

---

## Objetivo

Implementar la aplicación **Autrum** — un analizador de espectros de audio con tres componentes.

---

## Componentes de Autrum

### 1. Analizador (30%)
Entrada: streaming (micrófono) o batch (archivos WAV).

- Almacenar audio capturado en streaming; usuario controla: iniciar / detener / continuar / finalizar.
- Graficar la señal en el **dominio del tiempo**.
- Calcular la **transformada de Fourier** usando un módulo de software disponible.
- Graficar en **tiempo real** los componentes de frecuencia (dominio del tiempo y frecuencia simultáneamente).
- Generar archivo `.atm` (Autrum File) que contiene:
  - El audio original
  - Los datos para los gráficos en el dominio de la frecuencia

### 2. Reproductor (10%)
Entrada: archivos `.atm`.

- Reproducir audio simultáneamente con gráficos (dominio del tiempo y frecuencia).
- Controles: detener, cancelar, reanudar en cualquier momento.
- Explorar gráficos con zoom in / zoom out.

### 3. Comparador (30%)
Entrada: archivo `.atm` pregrabado + voz del usuario por micrófono.

- Aproximar en qué parte del audio grabado se encuentra la palabra/frase pronunciada.
- Al encontrar la coincidencia:
  - Reproducir audio desde ese punto.
  - Mostrar nivel de confianza (0–100%).
- Comparación en dos etapas:
  1. Comparación por **armónicos**
  2. Comparación por **potencia**

---

## Documento de Análisis (20%)
Máximo 4 páginas en Markdown. Usando Autrum, los gráficos y el libro **Tanenbaum, Computer Networks (4ta ed.)** — secciones:
- Bases teóricas para la comunicación de datos
- Medios de transmisión guiados
- Medios de transmisión inalámbrica

Debe responder:
- ¿Por qué las voces de los integrantes son diferentes?
- ¿Por qué la comparación de voces es tan poco exacta mediante armónicos?

---

## Documentación (10%)
Requerida en **Markdown**. Debe incluir:
- Guía de instalación y uso detallada.
- Conclusiones y recomendaciones.

---

## Restricciones Críticas (nota 0 si se incumple)

- **Python NO está permitido** como lenguaje de implementación.
- **Todo debe estar automatizado con Helm** (instalación de servicios incluida).
- La documentación es obligatoria.
- El lenguaje elegido debe quedar documentado.
- Toda la documentación en Markdown.

---

## Entrega

- Email con el proyecto en formato **tar.gz** + link al repositorio GitHub.
- La revisión es virtual; todos los integrantes deben estar presentes.
- El profesor decide en qué computadora probar (proyecto debe ser completamente reproducible con Helm).

---

## Evaluación Resumida

| Rubro | Valor |
|---|---|
| Autrum Analizador | 30% |
| Autrum Comparador | 30% |
| Autrum Reproductor | 10% |
| Documentación | 10% |
| Documento de preguntas | 20% |

---

## Recomendaciones del Profesor

- Peer-review semanal; no integrar todo al final.
- Crear repositorio GitHub e invitar al profesor.
- Commits y push regulares.
- Validar con tonos de frecuencia específica (ej: 400 Hz o 4000 Hz).
- Usar archivos WAV originales; probar con instrumentos musicales.

---

## Estado de Implementacion (sesion 2026-03-18)

### Lo que esta hecho (11 commits en main)

Toda la implementacion de codigo esta completa. Los archivos estan en su lugar y commiteados.

| Archivo | Estado |
|---|---|
| `CMakeLists.txt` | Completo (incluye wav_reader, Crow, Catch2, FFTW3, libsndfile) |
| `Dockerfile` | Multi-stage, debian:bookworm-slim |
| `helm/autrum/` | Chart.yaml, values.yaml, deployment.yaml, service.yaml (NodePort 30080) |
| `src/core/atm_file.{h,cpp}` | Completo — formato binario .atm little-endian |
| `src/core/fft_processor.{h,cpp}` | Completo — FFTW3 single precision |
| `src/core/wav_reader.{h,cpp}` | Completo — libsndfile, mezcla a mono |
| `src/analyzer/analyzer.{h,cpp}` | Completo — estados IDLE/RECORDING/PAUSED, genera .atm |
| `src/player/player.{h,cpp}` | Completo — thread de reproduccion, seek atomico |
| `src/comparator/comparator.{h,cpp}` | Completo — armonicos (60%) + potencia (40%) |
| `src/server/web_server.{h,cpp}` | Completo — todos los endpoints REST + 3 WebSockets, mutex thread-safe |
| `src/main.cpp` | Completo — integra todos los modulos |
| `frontend/index.html` | Tres pestanas: Analizador, Reproductor, Comparador |
| `frontend/app.js` | WebSocket + REST + Web Audio API completo |
| `frontend/style.css` | Dark theme |
| `frontend/mic-processor.js` | AudioWorklet para captura de microfono |
| `tests/test_atm_file.cpp` | 3 tests |
| `tests/test_fft_processor.cpp` | 3 tests |
| `tests/test_analyzer.cpp` | 3 tests |
| `tests/test_player.cpp` | 3 tests |
| `tests/test_comparator.cpp` | 2 tests |
| `docs/README.md` | Estructura completa con todas las secciones requeridas |
| `docs/analysis.md` | Estructura lista — falta completar con graficas reales del equipo |
| `.gitignore` + `.dockerignore` | Creados |

### Problema pendiente: Docker build falla

**Error:** `mkdir: cannot create directory 'build': File exists`

**Causa:** El directorio `build/` existe localmente y Docker lo copia al contexto antes de que el `.dockerignore` tenga efecto (posiblemente por cache de layers).

**Solucion a intentar al reanudar:**
```bash
docker build --no-cache -t autrum:latest .
```
Si eso pasa la etapa de cmake/make, el problema era solo el cache. Si hay errores de compilacion reales, los errores apareceran en el output y habra que corregirlos.

### Siguiente paso al reanudar

1. Correr `docker build --no-cache -t autrum:latest .` y ver el output completo
2. Si compila: `helm install autrum ./helm/autrum` y probar en el navegador
3. Si hay errores de compilacion: leerlos y corregirlos
4. Una vez desplegado: completar `docs/analysis.md` con graficas reales (vale 20% de la nota)
5. Empaquetar como tar.gz y subir a GitHub para entrega
