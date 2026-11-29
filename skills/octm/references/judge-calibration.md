# Calibrar un juez antes de confiarle una decision

Un juez de contrato (rol `juez_de_contrato`) responde una sola pregunta: *¿el artefacto
cumple la promesa?*. Esa pregunta es pequena, pero la respuesta no es gratis: sale de un
modelo con sesgos conocidos, sobre una unica muestra, y a veces de un solo provider.

Este documento es el protocolo para no tratarlo como oraculo.

---

## 1. Los sesgos que hay que esperar

| Sesgo | Como se manifiesta | Antidoto barato |
|---|---|---|
| **Posicion** | prefiere el primer candidato | invertir el orden y comparar |
| **Verbosidad / longitud** | prefiere respuestas largas | penalizar la longitud en la rubrica, o comparar longitudes |
| **Calidad superficial** | premia texto pulido y bien formateado | pedir la rubrica antes de la nota |
| **Propia preferencia** | se favorece a si mismo | no usarlo para comparar artefactos propios |
| **Sycophancy** | aprueba lo que el usuario afirma | el juez no ve la afirmacion del usuario antes de calificar |

Fuente: "Judging the Judges" (arXiv 2604.23178) para el screening de formato, posicion y
longitud; MLflow, "LLM Judge Calibration", para los sesgos de calidad superficial,
verbosidad y fluencia; y la encuesta de LLM-as-a-judge (The Innovation, 2025) para el
marco de fiabilidad. Fuentes con URL en `sota.md`.

---

## 2. Protocolos de calibracion

### 2.1 Consistencia de intercambio (barato, siempre)

Se evaluan dos veces el mismo par de candidatos con el orden invertido. Si el veredicto
cambia, el juez no es confiable para esa comparacion y la conclusion no se usa. Coste:
dos llamadas. Se aplica solo a comparaciones pareadas (pointwise contra pointwise).

### 2.2 Contraste con un subconjunto humano (barato y decisivo)

La literatura propone que no hace falta etiquetar todo el corpus para saber si el juez
sirve: un **subconjunto modesto** de ejemplos anotados por personas basta para decidir si
el juez puede sustituir al anotador (alt-test, ACL 2025). El modelo HERA va mas alla del
acuerdo de la puntuacion: construye respuestas en **niveles de calidad predefinidos**, con
rubrica y justificacion por nivel, y mide si el juez discrimina los niveles — que es lo
que importa cuando la rubrica tiene varias dimensiones.

Uso en OCTM: cuando una decision es cara (publicar, borrar, pagar) y no hay confianza
previa en el juez, se anotan a mano entre 10 y 30 casos del propio dominio, se mide el
acuerdo por dimension y se decide con esa tabla.

### 2.3 N muestras y tasa de acierto (para lo no determinista)

Si el artefacto lo produce un modelo, un veredicto sobre una muestra no es una
conclusion. Se corren **n repeticiones** y se mide la tasa; el umbral va escrito en la
spec antes de correr. Con n=1 no hay tasa: hay una muestra, y se dice.

La referencia de cuatro intentos por tarea en FrontierHarness Eval y las ejecuciones
múltiples del benchmark Harness-Bench dan el orden de magnitud util para una tasa
estable sin inflar el presupuesto.

### 2.4 Consenso multi-muestra (caro, para decisiones caras)

El rol `consenso_de_juez` devuelve veredicto modal mas intervalo de confianza, con N
acotado. Se usa cuando:

- la decision es **irreversible** (publicar, borrar, migrar, pagar),
- el veredicto de una sola muestra sale "alineado" pero el artefacto toca algo sensible,
- dos corridas previas dieron veredictos distintos.

No se usa para: reruns de rutina, correcciones mecanicas, ni para "estar seguro" de algo
que ya salio limpio dos veces. El coste se multiplica por N.

---

## 3. Como se lee un veredicto

- **Veredicto**: `alineado` (la entrega cumple la promesa), `desviacion detectada` (la
  entrega se fue de la promesa), `requiere humano` (el juez no puede decidir).
- **Razonamiento**: suele venir en el idioma del modelo y con errores tipograficos. Es
  la salida del modelo, no el veredicto: se traduce al reportarlo y se cita literal cuando
  importa.
- **Confianza**: el numero de confianza **de una sola muestra y un solo provider no es una
  medida**. Se reporta como lo que es.
- **Caveats del propio juez**: cuando el veredicto viene de una sola fuente, el juez lo
  advierte; ese aviso es informacion, no ruido.
- **Veredictos antiguos**: la historia de los veredictos no siempre esta en la tool de
  historial; a veces hay que leerla del almacenamiento del servicio.

## 4. Las tres reglas que no se negocian

1. **No reintentar con el mismo artefacto.** Si el veredicto fue desviacion, se cambia el
   artefacto o la promesa. Repetir sin cambios no puede cambiar el veredicto: gasta
   presupuesto y falsea la medicion.
2. **`requiere humano` es una parada, no una sugerencia.** No se reintenta, no se
   reinterpreta, no se corrige el artefacto para contentar al juez. Se escala con el
   artefacto, la spec y el razonamiento a la vista.
3. **Un veredicto de capa 2 no se usa para la operabilidad.** La capa 2 responde por la
   promesa; la operabilidad la responde la capa 1. Si un veredicto protesta por el numero
   de tools o por un total desalineado, el defecto esta en el catalogo: se regenera desde
   los datos y se republica.

## 5. Umbrales de referencia

| Situacion | Minimo | Nota |
|---|---|---|
| Correccion de codigo | suite verde + fallo por la razon correcta | no necesita juez |
| Veredicto de contrato en entrega de riesgo bajo | 1 muestra | el razonamiento se lee y se cita |
| Veredicto en entrega de riesgo medio | 1 muestra + consistencia de intercambio si es pareado | |
| Decision irreversible | N muestras con intervalo de confianza, o revision humana | el umbral se escribe antes |
| Afirmacion factual externa | fuente de primer nivel del proyecto + fecha de consulta | una nota de prensa no es fuente |
