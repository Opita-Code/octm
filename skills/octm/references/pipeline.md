# Pipeline: las siete fases

Cada fase tiene un criterio de salida y una trampa propia. El orden importa: las fases
baratas van primero y las caras al final, porque cada fase posterior presupone que la
anterior esta.

```
0 ENCUADRE     -> 1 BASELINE     -> 2 DETERMINISTA -> 3 EVIDENCIA
   -> 4 CONTRATO -> 5 CALIBRACION  -> 6 CIERRE
```

---

## 0. Encuadre — la intencion y el criterio, por escrito

**Que se hace:** se elige una (o varias) de las nueve intenciones y se escribe el criterio
de salida **antes** de ejecutar nada. Si la intencion es `promesa`, ademas se escribe la
spec.

**Criterio de salida:** existe una intencion declarada con su criterio de salida
redactado, y existe una spec si la intencion la requiere.

**Trampa:** el criterio escrito despues siempre se cumple. Un criterio que se redacta
despues de ver el resultado no es un criterio: es una racionalizacion. Escribirlo primero
cuesta dos minutos y es la unica defensa real contra el teatro.

**Salida de la intencion `promesa` sin spec:** la intencion queda **no cubierta**, con el
motivo "no hay promesa escrita". No se inventa una spec retrospectiva para tener algo
que juzgar.

## 1. Baseline — que estaba verde antes

**Que se hace:** se registra el estado previo: la suite que pasaba, el golden de salida, el
hash del artefacto, el diff. En un repositorio, `git status` y `git diff` antes de tocar
nada.

**Criterio de salida:** hay un baseline registrado y comparable.

**Trampa:** sin baseline, "el resultado es el mismo que antes" no es verificable, y una
regresion se confunde con un comportamiento que nunca existio.

## 2. Determinista — la capa que cuenta

**Que se hace:** linter, tests, golden, property-based, differential. Es la unica capa que
no depende de un modelo y por eso es la que ancla todo lo demas.

**Criterio de salida:** codigo de salida limpio y **el primer fallo con su mensaje**. Un
"todo verde" sin el primer fallo es un resultado sin diagnostico.

**Trampa:** el test que pasa por la razon equivocada. Un test que falla por un error de
import o por un nombre mal escrito no esta probando el comportamiento: esta probando que
el archivo existe. Por eso el criterio de `correccion` exige que el test nuevo falle por
asercion.

**Trampa 2:** el golden que se actualiza sin motivo. Cada cambio de golden es una decision
que se escribe; si no, la regresion se vuelve invisible.

## 3. Evidencia — las afirmaciones externas

**Que se hace:** para cada afirmacion sobre el mundo exterior (una version, un CVE, una
fecha, un comportamiento de un servicio), se busca la fuente de primer nivel del
proyecto y se anota la fecha de consulta.

**Criterio de salida:** toda afirmacion factual externa tiene fuente primaria y fecha.

**Trampa:** la cascada de fuentes. Un articulo que repite un anuncio de release no es
corroboracion: es la misma afirmacion a un hop de distancia. Para version, fecha de
release, atribucion de CVE o version de fix, la fuente es la del vendor.

**Trampa 2:** el motor de busqueda que devuelve cero resultados. En el servidor de
research usado aqui, el intent academico devolvio vacio con errores de parametro en el
backend, y varios backends se saltan en silencio cuando falta su credencial: un
resultado vacio **no** es prueba de ausencia. Hay que leer que backends se intentaron.

## 4. Contrato — el veredicto

**Que se hace:** se publica el artefacto contra su spec y se lee el veredicto: alineado,
desviacion detectada, o requiere humano.

**Criterio de salida:** un veredicto por **artefacto logico**. Ni uno por archivo, ni
varios por el mismo artefacto.

**Trampa:** el bucle de reintento. Si el veredicto fue desviacion, se corrige el
artefacto (o la promesa) y se vuelve a publicar **con algo distinto**. Repetir con el
mismo artefacto no puede cambiar el veredicto: consume presupuesto y falsea la medicion.

**Trampa 2:** el veredicto que pide humano. Ese veredicto **para**: no se reintenta, no
se reinterpreta, no se "corrige" el artefacto para contentar al juez. Se escala a una
persona con el artefacto, la spec y el razonamiento del juez a la vista.

**Trampa 3 (la mas cara):** el juez que falla por un detalle de conteo. Un veredicto que
protesta sobre el numero de tools o sobre un total desalineado es un **defecto del
catalogo**, no una desviacion del entregable: se regenera el catalogo desde los datos y se
republica. Por eso el catalogo es dato generado y no prosa.

## 5. Calibracion — el veredicto es de fiar

**Que se hace:** antes de actuar sobre un veredicto caro, se contrasta: mas de una
muestra, o contraste con un patron local, o revision humana.

**Criterio de salida:** la confianza del veredicto esta respaldada por algo mas que la
salida del modelo, o la decision se escala a una persona.

**Trampa:** el intervalo de confianza redondeado. "confianza 0.99" con una sola muestra y
un solo provider no es una medida: es una palabra. El propio juez lo advierte en su
salida cuando hay una sola fuente.

**Trampa 2:** la sycophancy del juez. Los jueces tienen sesgo hacia las respuestas
largas, las ordenes y hacia las suyas propias. El antidoto barato es la **consistencia de
intercambio**: invertir el orden de dos candidatos y ver si el veredicto se mantiene.

## 6. Cierre — memoria y reporte

**Que se hace:** se escribe el hallazgo o la decision en memoria durable (autocontenido:
que se sepa, por que importa, y que alternativas se descartaron), y se genera el reporte
de la ronda.

**Criterio de salida:** una memoria durable por hallazgo o decision, y un reporte que
enumera las intenciones no cubiertas con su motivo.

**Trampa:** el cierre sin memoria. Una ronda que no deja nada escrito se repite desde
cero la proxima vez, con los mismos huecos.

---

## Presupuesto

| Capa | Gasto | Regla |
|---|---|---|
| C1 determinista | tiempo de CPU | siempre primero; nunca se negocia |
| C3 evidencia | llamadas de red | solo para afirmaciones externas; una fuente de primer nivel por afirmacion |
| C2 juzgada | tokens de juez | **un judge call por artefacto logico**; nunca por archivo |

El presupuesto se declara al abrir la ronda y se verifica al cerrarla. Si se excede, el
reporte lo dice; no se recorta en silencio.

## Cuadro de degradacion por fase

| Fase | Sin la herramienta | Que se pierde | Que se hace |
|---|---|---|---|
| 0 Encuadre | nunca | — | — |
| 1 Baseline | git ausente | la regresion | se declara no cubierta |
| 2 Determinista | nunca (es local) | — | — |
| 3 Evidencia | research MCP ausente | el acceso a fuentes | el fetch del harness; sin fuente, sin afirmacion |
| 4 Contrato | juez ausente | **toda la capa 2** | se declara ausente; decide una persona |
| 5 Calibracion | multi-muestra ausente | la confianza | se marca "confianza no verificada" |
| 6 Cierre | memoria ausente | la persistencia | el hallazgo queda en la conversacion y se dice |
