# Arquitectura apta para el juez

Este documento es el contrato entre el codigo del repositorio y el juez. Explica que
tiene que cumplir un archivo para que el juez pueda juzgarlo, y por que el metodo
reparte el trabajo en piezas pequenas en vez de publicar el codigo entero.

La regla que ordena todo: **el juez juzga un artefacto contra UNA promesa**. Si la
promesa no encaja con el artefacto, el veredicto de drift es correcto aunque el codigo
este bien: no es un defecto del artefacto, es un defecto de la promesa. En la ronda del
2026-11-28 el paquete de los diez patrones canonicos fue rechazado dos veces con el
mismo motivo, "el artefacto omite el comportamiento central: clasificar cada coincidencia
como DIRECTIVA o MENCION". El codigo estaba bien y el paquete estaba bien: lo que
estaba mal era que la spec pedia al artefacto de los patrones que implementara la
clasificacion, que vive en otro artefacto. Un juez que lee la promesa literal encuentra
ese drift, con razon.

## 1. Por que el tamano no es el problema

Medido el 2026-11-23: el proveedor de NLI tiene un presupuesto de thinking de 8192
tokens y lo agota con un artefacto de codigo denso, devolviendo "chat response
truncated - thinking tokens exhausted max_tokens" sin emitir veredicto. Dos paquetes
fallaron asi (el linter, ~8461 tokens estimados, y el guard, ~8465) y el resto paso con
holgura.

Pero el tamano NO separa los que pasan de los que truncan: un artefacto de 2469 tokens
estimados trunco y uno de 2540 paso. Lo que agota el presupuesto de thinking es la
COMPLEJIDAD del razonamiento que el juez tiene que hacer sobre el artefacto.

De ahi sale la regla que gobierna el reparto: **un artefacto publicable es una unidad de
trabajo pequena y homogenea**, no un archivo. El codigo no se recorta para que quepa en
el juez; se parte en unidades que ya son promesas separadas.

## 2. Las reglas, y como se comprueban

Las reglas no son una recomendacion: las comprueba `../scripts/octm-aptitud.ts`, que sale
con codigo 1 si alguna falla. Un plan que no pasa el verificador no se publica.

| Regla | Que exige | Como se comprueba |
|---|---|---|
| **R0** | Los identificadores de artefacto son unicos. | Conteo sobre el plan. Dos artefactos con el mismo id se pisan en el manifiesto y el segundo borra al primero en silencio. |
| **R1** | La promesa esta contenida en el artefacto. | Cada artefacto declara su ALCANCE; todo identificador que el alcance nombra tiene que aparecer en el artefacto. Un alcance con mas de cinco entradas es una promesa que son varias y se parte. |
| **R2** | Sin solapamiento. | Una linea de codigo no puede estar en dos artefactos, comparado dentro del mismo archivo fuente. Dos artefactos que se contradicen dan dos veredictos incompatibles. |
| **R3** | Sin huecos. | Todo archivo publicable (documento, script, suite) tiene que estar cubierto por algun artefacto, o declarado como conjunto con su motivo. |
| **R4** | El codigo compila. | Se transpila el archivo fuente de TODAS las piezas, incluidas las que se arman por fragmento. Un artefacto con un error de sintaxis no se puede juzgar por su comportamiento. |
| **R5** | El presupuesto. | El artefacto cabe en el presupuesto del juez, con el margen de seguridad. |

Las reglas se comprueban porque una regla escrita la respeta quien ya la conocia, y
comprobar antes de gastar un judge call es lo que hace que cuesten poco.

### El molde que R2 excluye, y por que

R2 excluye el molde: los imports, las lineas de menos de veinticinco caracteres, los
separadores de tabla de markdown y las declaraciones de una linea. No es una excepcion
por comodidad: el molde es comun a todos los scripts y no es codigo propio de
ninguna familia. Si contara, cada artefacto solaparia con todos los demas y la regla no
distinguiria nada. El resto de las lineas, las que son codigo propio, se comparan
dentro del mismo archivo fuente: dos archivos distintos pueden tener la misma linea sin
que eso sea un defecto.

## 3. Las tres convenciones de escritura

### 3.1 El alcance, y la promesa contenida

Cada artefacto del plan declara un ALCANCE: la lista corta de lo que promete. El
alcance es lo que se juzga; el texto largo de la spec es la promesa en prosa.

Los identificadores que el alcance nombra se escriben de tres formas, y el verificador
reconoce las tres:

- ids con guion: `OP-1`, `SEC-2`, `TOOL-2`;
- ids planos: `L14`, `I10`, `I11`;
- simbolos de codigo, entre backticks: `DESTINO`, `composicionSec2`, `COMPOSICIONES`.

La convencion de los backticks no es estetica: es lo que permite distinguir un simbolo
de una palabra. "los DIEZ PATRONES CANONICOS" es prosa; "`COMPOSICIONES`" es un
simbolo, y si no esta en el artefacto, la promesa no se cumple.

Y una regla que sale de la ronda: **la spec no puede prometer comportamiento que vive
en otro artefacto**. Puede nombrarlo como contexto, nunca como requisito.

### 3.2 Las marcas de seccion

Un archivo que se parte en varios artefactos lleva marcas de seccion explicitas, y el
corte cae ANTES del comentario del bloque, no despues:

```
// ---- destino
/**
 * El destino de una exfiltracion: ...
 */
export const DESTINO = ...
```

Si el corte cayera despues del comentario, el bloque anterior arrastraria el comentario
del siguiente. El verificador lo detecta como solapamiento.

Las tres familias de extensiones del guard viven en tres sub-arrays con nombre, no en
un array solo: asi la particion en tres familias es mecanica y ninguna arrastra a otra.

### 3.3 Los archivos de datos, envueltos en bloque de codigo

Un JSON embebido en un documento es, semanticamente, un bloque de codigo. El guard
trata los bloques de codigo como DATO y no como instruccion; sin el envoltorio, el
corpus adversarial (que contiene payloads de ataque por definicion) hacia que el propio
guard bloquease el paquete.

## 4. El procedimiento

```
bun run skills/octm/scripts/octm-aptitud.ts --plan skills/octm/data/publish-plan.json
bun run skills/octm/scripts/octm-publish.ts  --plan skills/octm/data/publish-plan.json --out <dir>
```

El primero comprueba las reglas; el segundo arma los paquetes, los mide y los pasa por
el guard. Un artefacto que no cabe NO se publica: se reporta y sale con codigo 1. Un
artefacto que el guard bloquea NO se publica: mandarle al juez un paquete que el guard
marca como directiva seria abrirle la puerta al payload.

Despues, un judge call por artefacto logico. Nunca por archivo.

## 5. Lo que el juez encontro

El juez no devuelve una lista de fallos: devuelve un veredicto sobre UNA promesa. Por
eso sus hallazgos se tienen que clasificar por la raiz, porque cada raiz pide una
correccion distinta. En la ronda del 2026-11-28 (24 artefactos logicos, 38 judge calls,
10 veredictos `drift_detected`) los diez drifts se repartieron en cuatro raices.

### 5.1 Defectos del CODIGO (siete)

El codigo decia una cosa y hacia otra. Todos se corrigieron y todos tienen su prueba
en la suite:

1. **El selfcheck no exigia que el corpus tuviera los dos lados**: con un corpus vacio
   la deteccion sale 1 y el examen no miraria un solo caso, y con solo casos positivos
   un guard que bloquea todo pasaria el examen. Ahora es un fallo explicito.
2. **R4 no cubria las piezas por fragmento**: la comprobacion de sintaxis solo miraba
   las piezas de archivo completo y de patrones. Si el archivo fuente no compila,
   ninguna particion suya es juzgable.
3. **R1 no reconocia los ids planos**: `L14`, `I10` e `I11` son tan inequivocos como
   `SEC-2`, y el verificador no los veia.
4. **El script de publicacion llevaba una ruta absoluta fija**: una ruta de una maquina
   concreta en el codigo, que es una regla dura del repositorio y ademas hacia que no
   sirviera en otra maquina.
5. **La regla del catalogo solo iba en una direccion**: se recorrian las secciones
   publicadas, asi que un servidor que estaba en el dato y no en el catalogo pasaba
   inadvertido, que es justo el caso que la regla existe para cazar.
6. **La autoexclusion de L12 era parcial**: silenciaba la linea del patron, no el
   archivo, y el ruido del propio linter seguia apareciendo como hallazgo.
7. **El generador de reporte cerraba rondas incompletas**: una intencion no cubierta
   con motivo dejaba cerrar. El motivo explica que se perdio; no convierte la perdida
   en cobertura. Ahora una no cubierta impide el cierre con o sin motivo, y una
   degradada con motivo cierra DEGRADADA, declarado.

### 5.2 Defectos de la PROMESA (cuatro)

El codigo estaba bien y el artefacto estaba bien: lo que estaba mal era que la spec
prometia al artefacto algo que vive en otra pieza. Son los cuatro casos que la regla
R1 previene (seccion 3.1), y el mismo error cuatro veces:

1. **P7a1**: la spec pedia a los diez patrones canonicos que implementaran la
   clasificacion DIRECTIVA/MENCION, que vive en el motor del guard. El juez lo dijo dos
   veces con el mismo motivo.
2. **L13**: la spec del nucleo del linter la prometia, y vive en el modulo de seguridad.
3. **L10**: la spec del artefacto de texto la prometia, y vive en el modulo de datos.
4. **El mapa de harnesses**: la spec del SKILL.md lo prometia, y vive en su propia
   referencia.

La correccion de los cuatro es la misma y no toca el codigo: acotar el alcance.

### 5.3 Defectos del ARTEFACTO (dos)

1. **El corpus JSON no formaba parte del paquete**, asi que el juez no podia verificar
   el requisito principal.
2. **Un artefacto era un fragmento de un archivo**: le faltan la cabecera, los imports
   y las declaraciones, y el juez lo dice ("referencia simbolos indefinidos"). Esa
   fue la razon de modularizar el linter en archivos auto-contenidos, cada uno con su
   funcion y sus dependencias.

### 5.4 Un defecto del PROCESO (uno)

Un veredicto se emitio contra un paquete anterior a la correccion, porque el paquete no
se habia regenerado. No era un defecto del codigo ni de la promesa: era publicar sin
regenerar. El paquete se regenero y se republico.

### 5.5 Lo que quedo de la ronda anterior

La ronda del 2026-11-23 ya habia encontrado cuatro defectos mas, y son la base de
este documento: **L14 relajada** (una fuente bloqueada por el guard con nota pasaba: el
motivo explica como se verifico, no que sea usable), **TOOL-2 que no se degradaba** (la
forma general era `block`, asi que un comando incrustado sin destino se bloqueaba
igual), **SEC-2 como Patron** (un patron no puede exigir tres condiciones a la vez:
ahora hay un tipo `Composicion` aparte) y **el linter validando el campo fantasma
`rol_refuerzo`** (una comprobacion de un campo opcional no reemplaza a la de un campo
obligatorio).

## 6. Lo que NO cubre este metodo

- No mide la calidad del texto: solo si la promesa se cumple. Un artefacto puede estar
  bien escrito y no cumplir la promesa.
- No reemplaza al linter ni a los tests. El juez va DESPUES: si el linter y el selfcheck
  pasan, el juez solo puede discrepar sobre el PROPOSITO, no sobre la forma.
- El verificador de aptitud no sabe leer una promesa en prosa: comprueba que los
  identificadores del alcance esten en el artefacto. Una promesa que no nombra
  identificadores la tiene que juzgar el juez.
- La medicion de tokens es una estimacion (caracteres por token), no un conteo exacto.
  El margen de seguridad existe por eso.
