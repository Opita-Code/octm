/**
 * octm-lint-ascii.ts — L17: la geometria del arte ASCII de la documentacion.
 *
 * POR QUE una regla propia, y no una mas del escaneo de texto: el arte ASCII se rompe
 * de una forma que ninguna de las otras reglas ve. Un bloque con la caja descuadrada,
 * o un arbol cuyas columnas no coinciden, son TEXTO PERFECTO: no hay ni ruta rota, ni
 * secreto, ni palabra pegada, ni caracter de reemplazo. El defecto solo aparece en
 * pantalla, y solo si alguien mira.
 *
 * OCURRIO (2026-11-29): el arbol del repositorio salia como parrafo, fuera de un bloque
 * de codigo. En markdown, un parrafo se renderiza con la fuente proporcional del texto:
 * los espacios multiples no alinean nada y el arbol se veía roto en GitHub aunque el
 * texto fuera correcto. Ni el linter ni la suite lo podian ver, porque el texto estaba
 * bien. Lo que se rompio era el RENDER.
 *
 * LAS DOS REGLAS que trae el modulo (octm-ascii.ts):
 *  R1  el arte vive dentro de un bloque de codigo;
 *  R2  dentro del bloque, las columnas cuadran (arbol y caja).
 *
 * SIN DEPENDENCIAS, SIN RED.
 */
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { add, files } from "./octm-lint-contexto.ts";
import { revisarAscii } from "./octm-ascii.ts";

export function revisarAsciiDocumentacion(): void {
  for (const f of files) {
    if (extname(f) !== ".md") continue;
    const problemas = revisarAscii(readFileSync(f, "utf8"));
    for (const p of problemas) add(f, p.linea, "error", "L17", `${p.regla}: ${p.msg}`);
  }
}
