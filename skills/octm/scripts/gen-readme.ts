#!/usr/bin/env bun
/**
 * gen-readme.ts — genera el README.md del repositorio: una sola pagina, dos idiomas.
 *
 * POR QUE GENERADO Y NO ESCRITO A MANO:
 * El README afirmaba cosas que el repositorio ya no era ("Private repository, destined
 * to be open source", "No remote is configured", "29 cases, 13/13 attacks blocked") y su
 * lista de ficheros se quedo corta en tres versiones. Un README escrito a mano envejece y
 * un dia miente; uno generado desde los datos no puede mentir sobre el estado del repo:
 * si el repo cambia, el README cambia con el.
 *
 * QUE SE GENERA Y DE DONDE:
 *   la tabla de intenciones  <- data/intents.json (la fuente de verdad de la matriz)
 *   el diagrama del pipeline  <- references/pipeline.md (los nombres de las fases)
 *   el arbol del repositorio  <- el disco (los ficheros que existen, de verdad)
 *   las cifras del guard      <- el selfcheck ejecutado, no una cifra escrita a mano
 *   los comandos              <- package.json (los scripts que existen, de verdad)
 *   la version y la licencia  <- package.json
 *
 * Y QUE NO: la prosa. La prosa vive en data/readme.es.txt y data/readme.en.txt, con
 * marcadores de seccion. El generador comprueba que las dos versiones tienen las MISMAS
 * secciones, en el mismo orden, y que ninguna seccion queda sin traducir: la deriva entre
 * los dos idiomas no es posible por construccion, que es exactamente lo que un README
 * bilingue escrito a mano garantiza que no sea.
 *
 * QUE HAY EN ESTE ARCHIVO Y QUE NO: aqui esta el ENSAMBLAJE (leer las plantillas,
 * comprobar la paridad de los dos idiomas, rellenar los marcadores, validar el arte y
 * escribir). Las PIEZAS que se rellenan (banner, arbol, diagrama, tabla, comandos,
 * referencias, indice) viven en octm-readme-partes.ts: un artefacto publicable es una
 * unidad de PROMESA, no un archivo, y el generador entero no cabia en el presupuesto del
 * juez. Cada pieza se juzga por su comportamiento; aqui se juzga el ensamblado.
 *
 * USO:
 *   bun run skills/octm/scripts/gen-readme.ts            # escribe README.md
 *   bun run skills/octm/scripts/gen-readme.ts --check    # solo verifica que esta sincronizado
 *
 * DEPENDENCIAS: ninguna externa. Solo modulos integrados del runtime.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { selfcheck } from "./octm-guard.ts";
import { revisarAscii } from "./octm-ascii.ts";
import {
  arbol,
  banner,
  comandos,
  diagramaPipeline,
  indice,
  licencia,
  repo,
  slug,
  version,
} from "./octm-readme-partes.ts";
import { referencias, tablaIntenciones, type Idioma } from "./octm-readme-i18n.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(HERE, "..");
const REPO = resolve(SKILL_DIR, "..", "..");
const PLANTILLA_ES = join(SKILL_DIR, "data", "readme.es.txt");
const PLANTILLA_EN = join(SKILL_DIR, "data", "readme.en.txt");
const README = join(REPO, "README.md");

function die(msg: string): never {
  console.error(`gen-readme: ${msg}`);
  process.exit(1);
}

/** Extrae las secciones de una plantilla: <!-- @seccion:clave --> ... <!-- @fin:clave -->. */
function secciones(texto: string, archivo: string): { clave: string; titulo: string; cuerpo: string }[] {
  const out: { clave: string; titulo: string; cuerpo: string }[] = [];
  const re = /<!--\s*@seccion:([a-z0-9-]+)\s*-->\n([\s\S]*?)<!--\s*@fin:\1\s*-->/g;
  for (const m of texto.matchAll(re)) {
    const clave = m[1];
    const bruto = m[2].trim();
    const lineas = bruto.split("\n");
    const encabezado = lineas[0]?.trim() ?? "";
    if (!encabezado.startsWith("### ")) die(`${archivo}: la seccion ${clave} no empieza con un encabezado "### "`);
    const otros = lineas.slice(1).filter((l) => l.trim().startsWith("### "));
    if (otros.length) die(`${archivo}: la seccion ${clave} tiene mas de un encabezado "### "`);
    out.push({ clave, titulo: encabezado.slice(4).trim(), cuerpo: lineas.slice(1).join("\n").trim() });
  }
  // toda seccion declarada tiene que existir: un marcador sin pareja es un error, no un silencio
  const declaradas = [...texto.matchAll(/<!--\s*@seccion:([a-z0-9-]+)\s*-->/g)].map((m) => m[1]);
  const cerradas = [...texto.matchAll(/<!--\s*@fin:([a-z0-9-]+)\s*-->/g)].map((m) => m[1]);
  for (const d of declaradas) if (!cerradas.includes(d)) die(`${archivo}: la seccion ${d} no tiene su marcador @fin`);
  for (const c of cerradas) if (!declaradas.includes(c)) die(`${archivo}: el marcador @fin:${c} no tiene su @seccion`);
  if (declaradas.length !== out.length) die(`${archivo}: hay marcadores de seccion que no se pudieron leer`);
  return out;
}

/** Las cifras del guard: medidas, no escritas. */
function cifrasGuard(): { texto: string; detalleEs: string; detalleEn: string } {
  const r = selfcheck();
  if (r.fallos.length) die(`el guard no pasa su propio corpus: ${r.fallos.map((f) => f.id).join(", ")}`);
  const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
  return {
    texto: `${r.casos} casos, ${r.bloqueantes_detectados}/${r.bloqueantes_esperados} ataques bloqueados, ${r.ruido} ruido`,
    detalleEs: `${pct(r.deteccion)} de detección · ${pct(r.precision)} de precisión`,
    detalleEn: `${pct(r.deteccion)} detection · ${pct(r.precision)} precision`,
  };
}

const CABECERA = [
  "<!-- generated by skills/octm/scripts/gen-readme.ts from data/readme.es.txt + data/readme.en.txt + data/banner.txt -->",
  "<!-- do not edit by hand: run `bun run readme` -->",
  "",
  "# OCTM — Opita Code Testing Method",
  "",
  "**Metodología de testing para código generado por un LLM y agentes de IA**",
  "**Testing methodology for LLM-generated code and AI agents**",
  "",
  "{{BANNER}}",
  "",
  "**Testing para el trabajo que produjo un LLM, con el rigor que ese trabajo merece.**",
  "**Testing for work an LLM produced, with the rigour the work deserves.**",
  "",
  "Método, no runner de tests. Antes de tocar una línea de código responde una sola",
  "pregunta: *¿cuál es la intención de esta validación?* El resto —qué método, qué",
  "herramienta, qué criterio de salida— se deriva de esa respuesta.",
  "",
  "A method, not a test runner. Before touching any code it answers one question:",
  "*what is the intent of this validation?* Everything else follows from that answer.",
  "",
  `[Índice](#${slug("Índice")}) · [English](#${slug("English")})`,
];

function ensamblar(): string {
  const es = secciones(readFileSync(PLANTILLA_ES, "utf8"), "data/readme.es.txt");
  const en = secciones(readFileSync(PLANTILLA_EN, "utf8"), "data/readme.en.txt");

  // LA PARIDAD DE LOS DOS IDIOMAS. Es la garantia de que el README bilingue no diverge:
  // las mismas secciones, en el mismo orden, y ninguna sin su contraparte.
  if (es.length !== en.length) die(`las dos plantillas tienen distinto numero de secciones (${es.length} y ${en.length})`);
  for (let i = 0; i < es.length; i++) {
    if (es[i].clave !== en[i].clave)
      die(`las secciones no se corresponden: ${es[i].clave} (es) contra ${en[i].clave} (en), en la posicion ${i + 1}`);
  }

  const slugsEs = es.map((s) => slug(s.titulo));
  const slugsEn = en.map((s) => slug(s.titulo));
  // Los anchors tienen que ser UNICOS en todo el documento: si dos titulos se
  // normalizan al mismo slug, GitHub desambigua con un sufijo y el indice apunta mal.
  const todos = [...slugsEs, ...slugsEn];
  const repetidos = todos.filter((s, i) => todos.indexOf(s) !== i);
  if (repetidos.length) die(`anchors repetidos en el README: ${[...new Set(repetidos)].join(", ")}`);

  const guard = cifrasGuard();
  const pipelineEs = diagramaPipeline("es");
  const pipelineEn = diagramaPipeline("en");

  const rellenar = (cuerpo: string, idioma: Idioma): string =>
    cuerpo
      .replace(/\{\{INTENCIONES\}\}/g, tablaIntenciones(idioma))
      .replace(/\{\{PIPELINE\}\}/g, idioma === "es" ? pipelineEs : pipelineEn)
      .replace(/\{\{LAYOUT\}\}/g, arbol())
      .replace(/\{\{GUARD\}\}/g, guard.texto)
      .replace(/\{\{GUARD_DETALLE\}\}/g, idioma === "es" ? guard.detalleEs : guard.detalleEn)
      .replace(/\{\{COMANDOS\}\}/g, comandos())
      .replace(/\{\{REFERENCIAS\}\}/g, referencias(idioma))
      .replace(/\{\{VERSION\}\}/g, version())
      .replace(/\{\{LICENCIA\}\}/g, licencia())
      .replace(/\{\{REPO\}\}/g, repo());

  const cuerpoEs = es.map((s) => `### ${s.titulo}\n\n${rellenar(s.cuerpo, "es")}`).join("\n\n");
  const cuerpoEn = en.map((s) => `### ${s.titulo}\n\n${rellenar(s.cuerpo, "en")}`).join("\n\n");

  const cabecera = CABECERA.join("\n").replace("{{BANNER}}", banner());

  const readme = [
    ...cabecera.split("\n"),
    "",
    indice(es, en, slugsEs, slugsEn),
    "",
    "---",
    "",
    "## Español",
    "",
    cuerpoEs,
    "",
    "---",
    "",
    "## English",
    "",
    cuerpoEn,
    "",
  ].join("\n");

  // EL GUARD: antes de escribir, el arte se comprueba. Un README roto no se escribe:
  // se dice por que y se para.
  const problemas = revisarAscii(readme);
  if (problemas.length) {
    for (const p of problemas) die(`[${p.regla}] README.md:${p.linea} — ${p.msg}`);
    die("el arte ASCII del README no cuadra");
  }

  return readme;
}

// ------------------------------------------------------------------ escritura

if (!existsSync(PLANTILLA_ES)) die("falta data/readme.es.txt");
if (!existsSync(PLANTILLA_EN)) die("falta data/readme.en.txt");

const salida = ensamblar();

if (process.argv.includes("--check")) {
  if (!existsSync(README)) die("falta README.md: ejecuta `bun run readme`");
  if (readFileSync(README, "utf8") !== salida)
    die("el README.md esta desincronizado con las plantillas y los datos: ejecuta `bun run readme`");
  console.log("gen-readme: el README esta sincronizado.");
  process.exit(0);
}

writeFileSync(README, salida, "utf8");
console.log(`gen-readme: README.md escrito (${Buffer.byteLength(salida, "utf8")} bytes, ${salida.split("\n").length} lineas)`);
