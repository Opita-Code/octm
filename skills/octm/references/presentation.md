# Presentación: el arte del README y las reglas que lo sostienen

El README abre con arte ASCII: el wordmark del proyecto y una caja con lo que el
método ofrece. Es arte plano, en un bloque de código, y las reglas que lo sostienen son
tres. Este documento las deja escritas y dice de dónde salen.

Y hay una cuarta, que no es de estilo sino de que el arte **no se rompa**: el guard.

## Las tres reglas

1. **El arte va en un bloque de codigo con etiqueta `text`.** Fuera de un bloque,
   GitHub colapsa los espacios y los asteriscos se vuelven cursiva: el arte se
   deshace. La etiqueta `text` ademas evita el resaltado de sintaxis, que colorearia
   el dibujo.
2. **El ancho objetivo son 80 columnas o menos.** Un bloque mas ancho que su
   contenedor hace scroll horizontal, y en un movil el lector ve solo la parte
   izquierda. Con la fuente de GitHub (celda de 7.477 px) en un movil de 375 px caben
   unas 41 columnas, asi que por encima de eso hay que deslizar el banner.
3. **El titulo y la descripcion van en markdown, no en el arte.** Ni los motores de
   busqueda ni los lectores de pantalla leen arte: el H1 del proyecto y el tagline van
   como texto normal, y el banner es el adorno que va debajo. Por eso el mensaje se lee
   completo en cualquier ancho, aunque el arte se corte.

## La caja: por que se valida

Una caja de dibujo se sostiene en que todas sus lineas miden lo mismo. Un espacio de
mas o de menos descuadra el marco, y el descuadre se ve en cualquier superficie que no
sea el editor donde se escribio.

El generador (`skills/octm/scripts/gen-readme.ts`) valida el banner antes de publicarlo: todas las
lineas de la caja tienen que medir lo mismo que el marco, el ancho maximo son 80
columnas y no puede haber tabuladores. Y un test comprueba lo mismo en la suite, asi
que un espacio de mas no puede colarse sin que falle la build.

Medido en Edge, que es el navegador real, con la pila monoespaciada que usa GitHub
(`ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
monospace`): las 40 lineas de la caja terminan en el mismo pixel y todos los glifos
miden el mismo ancho, sin glifo de respaldo. En `github.com` el codigo se renderiza a
13.6 px, o sea una celda de 7.477 px.

## Las fuentes

Las tres reglas estan en las guias que coinciden en ellas:

- [asciiart.pro](https://asciiart.pro/guides/ascii-art-github-readme) — "target 80
  columns or fewer", el bloque con etiqueta `text` y el H1 aparte.
- [lab.ascii](https://labascii.com/en/guides/readme-ascii-banner/) — "keep it under 80
  columns" y la tabla de anchos sugeridos (escritorio hasta 80 columnas, movil unas
  50).
- [comparetexts.net](https://comparetexts.net/blog/ascii-art-readme-github-formatting/) —
  los rangos (40-60 columnas para movil, 70-90 para terminal clasico, 100+ solo si se
  sabe que es escritorio).

Consultadas el 2026-11-28, con su hash y el veredicto del guard en
`skills/octm/data/research-ledger.json`.

## El guard: por qué el arte no se rompe

Un arte ASCII roto es **texto perfecto**. No hay ni ruta rota, ni secreto, ni palabra
pegada, ni carácter de reemplazo que lo delate: el defecto es de *render*, y solo se ve
en pantalla.

Pasó con el árbol del repositorio: salía como párrafo, fuera de un bloque de código. En
markdown, un párrafo se renderiza con la fuente proporcional del texto, donde los
espacios múltiples no alinean nada. El árbol se veía desparramado en GitHub y el texto
era correcto, así que ni el linter ni la suite lo podían ver: no había nada que ver en
el texto.

El guard vive en `skills/octm/scripts/octm-ascii.ts` y comprueba dos cosas:

- **R1 — el arte vive dentro de un bloque de código.** Una línea con glifos de dibujo
  fuera de un bloque se reporta.
- **R2 — dentro del bloque, las columnas cuadran.** En el árbol: todas las líneas del
  mismo nivel empiezan su descripción en la misma columna, esa columna avanza 3 por
  nivel, y el prefijo de cada rama es el de su padre. En una caja: todas las líneas del
  marco miden lo mismo.

Está en las dos capas. El generador **no escribe** un README que no lo cumpla:
`gen-readme.ts` llama al guard antes de escribir y para, con el motivo y la línea. Y la
regla **L17** del linter lo comprueba sobre el README que hay en disco, así que un
README roto rompe la build aunque se edite a mano.

El guard **parsea** el texto en vez de compartir la lógica del generador: si compartieran
el código, un error común a los dos pasaría el guard. Y la suite lo prueba contra un
README roto a propósito, porque un guard que nunca falla no está probado.
