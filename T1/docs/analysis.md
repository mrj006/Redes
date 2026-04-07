# Analysis de Espectros de Voz

## Introduction

Este documento analiza las diferencias en los espectros de voz entre los integrantes del equipo y examina la precisión del método de comparación por armónicos. El análisis se basa en gráficas generadas con la herramienta Autrum y en los conceptos teóricos del libro de Tanenbaum, *Computer Networks* (4ta ed.), capitulo 2.

---

## Por que las voces de los integrantes son diferentes?

Cada voz humana posee una frecuencia fundamental (F0) distinta, determinada por la longitud y tension de las cuerdas vocales. Según Tanenbaum (sección 2.1, Bases teóricas), cualquier señal periódica puede descomponerse en una serie de Fourier: una frecuencia fundamental más sus armónicos (múltiplos enteros de F0). Las diferencias anatómicas entre personas producen:

- **Frecuencia fundamental diferente:** voces graves tienen F0 típicamente entre 85-155 Hz; voces agudas entre 165-255 Hz.
- **Patron de armónicos diferente:** la forma del tracto vocal (cavidades de resonancia) amplifica o atenúa distintos armónicos, dando a cada voz su timbre característico.
- **Distribution de potencia espectral diferente:** la energía se concentra en distintos rangos de frecuencia.

---

## Por que la comparación de voces es tan poco exacta mediante armónicos?

La comparación por armónicos (identificar los bins de mayor magnitud en el espectro FFT) es sensible a varios factores que degradan su precision:

**1. Variabilidad intrínseca de la voz (Tanenbaum, sec. 2.3):**
La voz humana no es una señal estacionaria. Incluso la misma persona pronunciando la misma palabra varia en F0, intensidad y timbre entre repeticiones. El canal de transmission inalámbrico (el aire) introduce además reflexiones y ruido ambiental que alteran el espectro recibido.

**2. Sensibilidad al ruido de fondo:**
El ruido ambiental agrega componentes espectrales que pueden desplazar los bins dominantes y generar coincidencias falsas o perder coincidencias reales.

**3. Resolution espectral limitada:**
Con un tamaño de trama de 4096 muestras a 44100 Hz, la resolución frecuencial es aproximadamente 10.77 Hz por bin. Pequenas variaciones de F0 entre el habla de referencia y la captura en vivo pueden distribuir la energía entre bins adyacentes, reduciendo la puntuación de coincidencia.

**4. Diferencias de volumen:**
El algoritmo de comparación de potencia normaliza parcialmente el volumen, pero diferencias grandes entre la grabación de referencia y la captura en vivo reducen el nivel de potencia.

<br/>

## Referencias

- Tanenbaum, A. (2003). *Computer Networks* (4ta ed.). Prentice Hall.
  - sección 2.1: Bases teóricas para la comunicacion de datos
  - sección 2.2: Medios de transmission guiados
  - sección 2.3: Medios de transmission inalambrica
