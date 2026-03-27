# Analisis de Espectros de Voz

## Introduccion

Este documento analiza las diferencias en los espectros de voz entre los integrantes del equipo y examina la precision del metodo de comparacion por armonicos. El analisis se basa en graficas generadas con la herramienta Autrum y en los conceptos teoricos del libro de Tanenbaum, *Computer Networks* (4ta ed.), capitulo 2.

*Nota: Esta seccion debe completarse con graficas reales capturadas con Autrum y el analisis correspondiente una vez que la aplicacion este desplegada y funcionando.*

---

## Por que las voces de los integrantes son diferentes?

Cada voz humana posee una frecuencia fundamental (F0) distinta, determinada por la longitud y tension de las cuerdas vocales. Segun Tanenbaum (seccion 2.1, Bases teoricas), cualquier senal periodica puede descomponerse en una serie de Fourier: una frecuencia fundamental mas sus armonicos (multiplos enteros de F0). Las diferencias anatomicas entre personas producen:

- **Frecuencia fundamental diferente:** voces graves tienen F0 tipicamente entre 85-155 Hz; voces agudas entre 165-255 Hz.
- **Patron de armonicos diferente:** la forma del tracto vocal (cavidades de resonancia) amplifica o atenua distintos armonicos, dando a cada voz su timbre caracteristico.
- **Distribucion de potencia espectral diferente:** la energia se concentra en distintos rangos de frecuencia.

*[Insertar aqui capturas de las graficas FFT de cada integrante con sus espectros anotados]*

---

## Por que la comparacion de voces es tan poco exacta mediante armonicos?

La comparacion por armonicos (identificar los bins de mayor magnitud en el espectro FFT) es sensible a varios factores que degradan su precision:

**1. Variabilidad intrinseca de la voz (Tanenbaum, sec. 2.3):**
La voz humana no es una senal estacionaria. Incluso la misma persona pronunciando la misma palabra varia en F0, intensidad y timbre entre repeticiones. El canal de transmision inalambrico (el aire) introduce ademas reflexiones y ruido ambiental que alteran el espectro recibido.

**2. Sensibilidad al ruido de fondo:**
El ruido ambiental agrega componentes espectrales que pueden desplazar los bins dominantes y generar coincidencias falsas o perder coincidencias reales.

**3. Resolucion espectral limitada:**
Con un tamano de trama de 4096 muestras a 44100 Hz, la resolucion frecuencial es aproximadamente 10.77 Hz por bin. Pequenas variaciones de F0 entre el habla de referencia y la captura en vivo pueden distribuir la energia entre bins adyacentes, reduciendo la puntuacion de coincidencia.

**4. Diferencias de volumen:**
El algoritmo de comparacion de potencia normaliza parcialmente el volumen, pero diferencias grandes entre la grabacion de referencia y la captura en vivo reducen el puntaje de potencia.

*[Insertar aqui capturas comparando el espectro de la voz de referencia vs. la voz comparada, con el nivel de confianza obtenido]*

---

## Conclusiones

*[Completar con observaciones reales obtenidas con Autrum]*

---

## Referencias

- Tanenbaum, A. (2003). *Computer Networks* (4ta ed.). Prentice Hall.
  - Seccion 2.1: Bases teoricas para la comunicacion de datos
  - Seccion 2.2: Medios de transmision guiados
  - Seccion 2.3: Medios de transmision inalambrica
