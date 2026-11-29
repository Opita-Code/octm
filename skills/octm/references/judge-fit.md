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

## 5. Lo que el juez encontro en esta ronda

Seis defectos reales, todos en el codigo y ninguno en el formato del artefacto:

1. **L14 relajada**: una fuente bloqueada por el guard con nota pasaba. La nota explica
   como se verifico, no que sea usable: el bloqueo es un error sin excepcion.
2. **TOOL-2 no se degradaba**: la forma general era `block`, asi que un comando
   incrustado sin destino se bloqueaba igual. Ahora la forma general es `flag` y la
   restrictiva, que exige el destino, es la que eleva a `block`.
3. **SEC-2 mentia con el modelo de datos**: era un PATRON con `re: DESTINO`, y un
   patron no puede exigir tres condiciones a la vez. Ahora hay un tipo `Composicion`
   aparte, con su funcion y su catalogo.
4. **El linter validaba un campo fantasma**: `rol_refuerzo` no existe en el dato, y la
   comprobacion del rol principal solo actuaba si el campo estaba presente. Una
   comprobacion de un campo opcional no reemplaza a la de un campo obligatorio.
5. **La regla del catalogo solo iba en una direccion**: se recorrian las secciones
   publicadas, asi que un servidor que estaba en el dato y no en el catalogo pasaba
   inadvertido. Ahora se recorre el dato, y se comprueban las dos direcciones.
6. **El generador de reporte cerraba rondas incompletas**: una intencion no cubierta
   con motivo dejo cerrar la ronda. El motivo explica que se perdio; no convierte la
   perdida en cobertura.

Ademas, el juez no puede leer un artefacto que es un fragmento: le faltan la cabecera, los
imports y las declaraciones. Esa fue la razon de modularizar el linter en archivos
auto-contenidos, cada uno con su funcion y sus dependencias.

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
