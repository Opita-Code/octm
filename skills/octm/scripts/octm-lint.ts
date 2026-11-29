#!/usr/bin/env bun
/**
 * octm-lint.ts — el linter del metodo. Sin dependencias, sin red.
 *
 * Es el CORREDOR: carga el contexto, aplica los modulos de reglas en orden y reporta.
 * Las reglas viven en modulos separados, cada uno con sus propias dependencias:
 *
 *   octm-lint-contexto.ts    los tipos, los helpers y la cabecera que declara las reglas
 *   octm-lint-datos.ts       L1, L3/L4, L5 y L2 (la estructura y los datos)
 *   octm-lint-texto.ts       L6 a L12 (el escaneo de texto libre)
 *   octm-lint-seguridad.ts   L13 a L16 (la capa de seguridad)
 *   octm-lint-ascii.ts       L17 (la geometria del arte ASCII de la documentacion)
 *
 * POR QUE estan separados y no en un archivo: un archivo de treinta kilobytes con
 * dieciseis reglas mezcladas no se puede juzgar por partes, y una pieza de codigo que
 * el juez no puede leer no es una pieza verificada.
 */
import { files, findings, STRICT } from "./octm-lint-contexto.ts";
import { revisarDatos } from "./octm-lint-datos.ts";
import { revisarTexto } from "./octm-lint-texto.ts";
import { revisarSeguridad } from "./octm-lint-seguridad.ts";
import { revisarAsciiDocumentacion } from "./octm-lint-ascii.ts";

revisarDatos();
revisarTexto();
revisarSeguridad();
revisarAsciiDocumentacion();

const errors = findings.filter((x) => x.sev === "error");
const avisos = findings.filter((x) => x.sev === "aviso");

for (const f of findings) {
  console.log(`${f.sev === "error" ? "ERROR" : "aviso"} [${f.code}] ${f.file}:${f.line} — ${f.msg}`);
}
console.log(`\noctm-lint: ${errors.length} error(es), ${avisos.length} aviso(s) en ${files.length} archivo(s).`);

if (errors.length || (STRICT && avisos.length)) process.exit(1);
process.exit(0);

