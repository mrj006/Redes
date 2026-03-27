# Análisis de Espectros de Voz — Autrum

**IC7602 Redes — I Semestre 2026**

---

| Integrante | Carné |
|---|---|
| _Israel Antonio Herrera Campos_ | _2017080060_ |
| _Kendall Josué Piedra Navarro_ | _2023164712_ |
| _Raúl Sanabria Marroquín_ | _2020182835_ |
| _Jose Pablo Sequeira Chacón_ | _2019380131_ |


## ¿Por qué las voces de los integrantes son diferentes?

Esto se debe a que cada una de las voces es una señal analógica formada principalmente por una frecuencia fundamental y, de forma secundaria, por una serie de armónicos. La frecuencia de los armónicos de cada persona tiende a variar, por lo que solemos escuchar distintas voces. Según la teoría, cualquier señal periódica puede descomponerse en una suma de ondas o, mejor dicho, sinusoides. Como lo expresa Tanenbaum en la sección 2.1:

> *"Cualquier función periódica razonablemente bien comportada, g(t) con período T, puede construirse como la suma de un número (posiblemente infinito) de senos y cosenos."*
> — Tanenbaum, *Computer Networks* (4ta ed.), sección 2.1

Esto se realiza por medio de la Transformada de Fourier, implementada en el módulo del proyecto encargado de procesar el audio. Cuando se aplica a la voz de cada integrante, la amplitud del espectro tiende a ser distinta: la posición de la frecuencia fundamental es diferente —voces graves suelen tener una F₀ entre 85–155 Hz, mientras que voces más agudas se ubican entre 165–255 Hz— al mismo tiempo que son distintos todos los armónicos que la acompañan. Además, el "ancho de banda" es diferente para cada persona; esto se puede ver observando la curva que conecta los picos armónicos, la cual tiene una forma diferente para cada persona. Dicha curva refleja el efecto del tracto vocal actuando como un filtro resonante que amplifica ciertas bandas de frecuencia —llamadas formantes— de forma única para cada individuo, razón por la que Tanenbaum indica que la voz significativa para el habla se concentra en la banda de 300–3400 Hz (sección 2.1). Cada señal reparte su energía de forma diferente a lo largo del espectro, haciendo que dos señales que representan la misma palabra o, siendo rigurosos, ese mismo fonema, puedan ser percibidas como similares pero resulten tener un espectro diferente, con picos en frecuencias distintas y amplitudes distintas.

> **Evidencia en Autrum:** Al cargar en el Reproductor archivos `.atm` de distintos integrantes y comparar los espectros en el dominio de la frecuencia, se observa cómo la posición del pico fundamental y la distribución de armónicos difieren entre personas.

<!-- Insertar captura: dominio del tiempo y frecuencia de voz del integrante 1 -->
<!-- ![Espectro voz Integrante 1](./imagenes/espectro_voz_1.png) -->

<!-- Insertar captura: dominio del tiempo y frecuencia de voz del integrante 2 -->
<!-- ![Espectro voz Integrante 2](./imagenes/espectro_voz_2.png) -->

---

## ¿Por qué la comparación de voces es tan poco exacta mediante armónicos?

El algoritmo de comparación por armónicos de Autrum toma los bins de mayor magnitud en el espectro FFT de la voz capturada y los compara contra los bins dominantes del archivo `.atm` de referencia. Aunque la idea es razonable, en la práctica hay varios factores que hacen que los resultados no sean muy precisos.

**1. La voz es una señal no estacionaria**
A diferencia de un tono puro de 440 Hz que siempre se ve igual en el espectro, la voz humana no es estática: varía en F₀, intensidad y timbre incluso dentro de una misma palabra. Tanenbaum indica en la sección 2.1 que las señales de voz abarcan un ancho de banda que va desde los 100 Hz hasta los 6700 Hz y que su espectro cambia constantemente en el tiempo. Esto significa que la misma persona pronunciando la misma palabra dos veces va a producir espectros FFT distintos, lo que por sí solo ya reduce bastante la coincidencia de armónicos.

**2. El canal inalámbrico introduce degradación (sección 2.3)**
El sonido viaja por el aire, y el aire no es un canal perfecto. Tanenbaum describe en la sección 2.3 que las señales que se propagan de forma inalámbrica sufren atenuación (la amplitud cae con la distancia al micrófono), reflexiones y efecto multipath (el sonido rebota en paredes y llega con retardos que distorsionan el espectro), y ruido ambiental (que agrega componentes en frecuencias donde no debería haberlos). Todo esto altera los bins dominantes que el algoritmo detecta, generando tanto coincidencias falsas como pérdidas de coincidencias reales.

**3. Resolución espectral limitada**
Autrum procesa tramas de 4096 muestras a 44100 Hz, lo que resulta en una resolución de aproximadamente 10.77 Hz por bin. Eso parece bastante fino, pero si la F₀ de la voz varía aunque sea un poco entre la grabación de referencia y la captura en vivo, la energía se distribuye entre bins vecinos y la coincidencia baja. El algoritmo tolera una diferencia de ±2 bins (~±21 Hz), pero si la variación supera ese margen, la comparación falla aunque la palabra sea exactamente la misma.

**4. Comparación por potencia como segundo criterio**
Para compensar algo del problema anterior, Autrum combina la comparación de armónicos con una comparación por potencia (con un peso de 40% en el puntaje final). La idea es comparar la energía total de la señal en lugar de bins específicos. El problema es que, como señala Tanenbaum en la sección 2.1, la potencia es proporcional al cuadrado de la amplitud: si alguien habla el doble de fuerte, la potencia es cuatro veces mayor. Esa diferencia de volumen entre la referencia y la captura en vivo es difícil de normalizar del todo y afecta el puntaje.

**5. Segmentación temporal discreta**
La comparación trabaja sobre ventanas de 10 tramas, que equivalen a unos 226 ms de audio. Si la persona pronunció la palabra más rápido o más lento que en la grabación de referencia, los segmentos que se comparan no coinciden temporalmente y el puntaje cae, aunque fonéticamente la palabra sea la correcta.

> **Evidencia en Autrum:** Al usar el Comparador con el mismo integrante pronunciando la misma palabra dos veces, el nivel de confianza difícilmente supera el 70–80%; entre integrantes distintos baja aún más, lo que refleja todos los factores descritos.

<!-- Insertar captura: Comparador mostrando nivel de confianza con la misma voz -->
<!-- ![Comparador misma voz](./imagenes/comparador_misma_voz.png) -->

<!-- Insertar captura: espectro de referencia vs captura en vivo mostrando diferencia de bins -->
<!-- ![Espectro referencia vs captura](./imagenes/espectro_comparacion.png) -->

---

## Conclusiones

Las diferencias entre voces tienen una explicación física concreta: cada persona tiene una anatomía distinta que produce una F₀ diferente, un patrón de formantes propio y una distribución de energía espectral única. Todo esto se puede ver directamente en los gráficos de Autrum al comparar los archivos `.atm` de distintos integrantes.

En cuanto a la comparación por armónicos, el análisis muestra que es un método que tiene bastantes limitaciones en la práctica. La voz no es una señal estable, el canal de transmisión (el aire) introduce ruido y distorsión, y la resolución temporal y frecuencial del algoritmo no es suficiente para absorber las variaciones naturales del habla. Todo eso junto hace que los niveles de confianza sean bajos incluso en condiciones ideales.

Para mejorar la precisión habría que usar técnicas más robustas como los coeficientes MFCC o DTW, que están diseñadas específicamente para trabajar con las variaciones de velocidad, tono y volumen que el enfoque por armónicos no logra manejar bien.

---

## Referencias

- Tanenbaum, A. (2003). *Computer Networks* (4ta ed.). Prentice Hall.
  - Sección 2.1: Bases teóricas para la comunicación de datos
  - Sección 2.2: Medios de transmisión guiados
  - Sección 2.3: Medios de transmisión inalámbrica
- Material y lecciones vistas en clase.
