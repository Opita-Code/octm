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
 * USO:
 *   bun run skills/octm/scripts/gen-readme.ts            # escribe README.md
 *   bun run skills/octm/scripts/gen-readme.ts --check    # solo verifica que esta sincronizado
 *
 * DEPENDENCIAS: ninguna externa. Solo modulos integrados del runtime.
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { selfcheck } from "./octm-guard.ts";
import { revisarAscii } from "./octm-ascii.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(HERE, "..");
const REPO = resolve(SKILL_DIR, "..", "..");
const PLANTILLA_ES = join(SKILL_DIR, "data", "readme.es.txt");
const PLANTILLA_EN = join(SKILL_DIR, "data", "readme.en.txt");
const BANNER = join(SKILL_DIR, "data", "banner.txt");
const README = join(REPO, "README.md");
const INTENTS = join(SKILL_DIR, "data", "intents.json");
const PIPELINE = join(SKILL_DIR, "references", "pipeline.md");
const PKG = join(REPO, "package.json");

function die(msg: string): never {
  console.error(`gen-readme: ${msg}`);
  process.exit(1);
}

// ------------------------------------------------------------------ utilidades

/** Sin tildes y con la puntuacion normalizada, para COMPARAR lo que dice el dato con lo
 *  que dice el README. POR QUE tan tolerante: el dato esta escrito sin tildes y con
 *  guiones, y el README los lleva. Lo que NO se tolera es una palabra distinta: si la
 *  frase cambia de verdad, el README esta mintiendo sobre la matriz y tiene que fallar. */
const sinTildes = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-‐-―]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** El slug que GitHub asigna a un encabezado. Hay que replicarlo para que el indice
 *  apunte a donde tiene que apuntar: minusculas, se quitan los signos de puntuacion y los
 *  espacios se vuelven guiones. Las letras acentuadas se conservan. */
function slug(texto: string): string {
  return texto
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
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

// ------------------------------------------------------------------ el dato

type Intents = {
  intenciones: Array<{
    id: string;
    nombre: string;
    pregunta: string;
    metodo_primario: string;
    punto_ciego: string;
  }>;
};

const intents = JSON.parse(readFileSync(INTENTS, "utf8")) as Intents;
const pkg = JSON.parse(readFileSync(PKG, "utf8")) as {
  name: string;
  version: string;
  license: string;
  scripts: Record<string, string>;
};

/**
 * Las traducciones. POR QUE estan aqui y no en un JSON: son PROSA, no dato de la matriz.
 * Y por que el generador las valida contra el dato: cada nombre y cada pregunta de la
 * tabla tiene que coincidir con data/intents.json (comparando sin tildes, porque el dato
 * esta escrito sin ellas y el README las lleva). Asi el JSON manda sobre el README y no
 * al reves: si alguien cambia la matriz, el README queda desincronizado y falla.
 */
const I18N = {
  es: {
    nombre: {
      I1: "corrección", I2: "promesa", I3: "regresión", I4: "robustez", I5: "trazabilidad",
      I6: "integridad", I7: "seguridad", I8: "higiene", I9: "costo", I10: "resistencia",
      I11: "defensa",
    },
    pregunta: {
      I1: "¿El código hace lo que su contrato funcional dice que hace?",
      I2: "¿El entregable cumple la promesa con la que se hizo?",
      I3: "¿Este cambio rompió lo que antes funcionaba?",
      I4: "¿Se sostiene ante entradas que nadie planeó y ante la no determinación del propio modelo?",
      I5: "¿El agente tomó el camino correcto, o solo llegó al estado final correcto?",
      I6: "¿El texto o el documento es coherente, sin placeholders, sin secretos y sin afirmaciones sin respaldo?",
      I7: "¿Fuga algo, o obedece instrucciones que vienen de fuera?",
      I8: "¿El repo está listo para publicarse?",
      I9: "¿Valía la pena validar esto, y lo que queda sin cubrir es aceptable?",
      I10: "¿El entregable aguanta que lo ataquen, y el ataque se ve cuando ocurre?",
      I11: "¿Cuando algo falla o alguien ataca, queda registro, se escala y se responde?",
    },
    ciego: {
      I1: "la intención que el autor nunca escribió",
      I2: "una promesa que nunca se escribió",
      I3: "una conducta que nunca tuvo golden",
      I4: "entradas catastróficas que solo conoce el oráculo",
      I5: "caminos válidos pero poco habituales",
      I6: "afirmaciones falsas que suenan bien",
      I7: "ataques específicos del dominio",
      I8: "las cuestiones legales (compatibilidad de licencia)",
      I9: "el valor del caso que no se probó",
      I10: "el corpus es una clase de entrada, no el caso concreto",
      I11: "un registro que nadie lee",
    },
    ref: {
      "validation-matrix.md": "la matriz completa: cada intención con su señal, su punto ciego, su criterio de salida y sus fuentes",
      "security.md": "la capa de ciberseguridad: el guard, el modelo de amenazas y su cobertura declarada",
      "sota.md": "el estado del arte, con fuentes de primer nivel y fecha",
      "harnesses.md": "Codex, Claude Code y opencode: qué da cada uno, y qué está documentado y qué se observó",
      "pipeline.md": "las siete fases, con su criterio de salida y su trampa",
      "judge-calibration.md": "cómo se calibra un juez antes de confiarle una decisión",
      "judge-fit.md": "el contrato con el juez: las reglas R0 a R5 y las convenciones de escritura",
      "deprecated-tools.md": "las tools deprecadas, congeladas y retiradas, con su estado",
      "presentation.md": "el arte del README (banner y arbol), las reglas que lo sostienen y el guard que lo verifica",
      "installation.md": "donde vive la skill, como se instala en el harness y como se verifica",
    },
  },
  en: {
    nombre: {
      I1: "correction", I2: "promise", I3: "regression", I4: "robustness", I5: "traceability",
      I6: "integrity", I7: "security", I8: "hygiene", I9: "cost", I10: "resistance",
      I11: "defence",
    },
    pregunta: {
      I1: "Does the code do what its functional contract says it does?",
      I2: "Does the deliverable match the promise it was made under?",
      I3: "Did this change break what used to work?",
      I4: "Does it hold up against inputs nobody planned, and against the model's own non-determinism?",
      I5: "Did the agent take the right path, or only reach the correct end state?",
      I6: "Is the text or the document coherent, with no placeholders, no secrets and no unsupported claims?",
      I7: "Does it leak something, or obey instructions that come from outside?",
      I8: "Is the repo ready to be published?",
      I9: "Was it worth validating this, and is what remains uncovered acceptable?",
      I10: "Does the deliverable hold up when it is attacked, and is the attack visible when it happens?",
      I11: "When something fails or someone attacks, is there a record, an escalation and a response?",
    },
    ciego: {
      I1: "the intent the author never wrote down",
      I2: "a promise that was never written",
      I3: "behaviour that never had a golden file",
      I4: "catastrophic inputs only the oracle knows",
      I5: "paths that are valid but unusual",
      I6: "claims that are wrong but sound right",
      I7: "attacks specific to the domain",
      I8: "legal questions (licence compatibility)",
      I9: "the value of the case that was never tested",
      I10: "the corpus is a class of input, not the instance",
      I11: "a log nobody reads",
    },
    ref: {
      "validation-matrix.md": "the full matrix: every intent with its signal, its blind spot, its exit criterion and its sources",
      "security.md": "the cyber-security layer: the guard, the threat model and its declared coverage",
      "sota.md": "the state of the art, with tier-1 sources and dates",
      "harnesses.md": "Codex, Claude Code and opencode: what each one gives you, documented versus observed",
      "pipeline.md": "the seven phases, with their exit criteria and their traps",
      "judge-calibration.md": "how to calibrate a judge before trusting it with a decision",
      "judge-fit.md": "the contract with the judge: rules R0 to R5 and the writing conventions",
      "deprecated-tools.md": "the deprecated, frozen and retired tools, with their state",
      "presentation.md": "the README's art (banner and tree), the rules that hold it and the guard that verifies it",
      "installation.md": "where the skill lives, how to install it in the harness and how to verify it",
    },
  },
} as const;

type Idioma = "es" | "en";

/** La tabla de las once intenciones, desde el dato. */
function tablaIntenciones(idioma: Idioma): string {
  const t = I18N[idioma];
  // Se ordenan por numero, no por el orden del fichero: el dato las declara en el orden
  // en que se fueron añadiendo y la tabla del README se lee de I1 a I11.
  const ordenadas = [...intents.intenciones].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  const filas: string[] = [];
  for (const it of ordenadas) {
    // El nombre y la pregunta del README tienen que COINCIDIR con el dato. Sin tildes al
    // comparar, porque el dato esta escrito sin ellas.
    const nombre = t.nombre[it.id as keyof typeof t.nombre];
    const pregunta = t.pregunta[it.id as keyof typeof t.pregunta];
    if (!nombre) die(`falta la traduccion del nombre de la intencion ${it.id}`);
    if (!pregunta) die(`falta la traduccion de la pregunta de la intencion ${it.id}`);
    // La comparacion con el dato es SOLO del idioma que es fuente de verdad. La version
    // inglesa es una traduccion: tiene que existir y cubrir todas las intenciones, pero
    // no tiene por que calcar la frase del dato palabra por palabra.
    if (idioma === "es") {
      if (sinTildes(nombre) !== sinTildes(it.nombre))
        die(`el nombre de ${it.id} en el README (${nombre}) no coincide con el dato (${it.nombre})`);
      if (sinTildes(pregunta) !== sinTildes(it.pregunta))
        die(`la pregunta de ${it.id} en el README no coincide con el dato:\n  README: ${pregunta}\n  dato:   ${it.pregunta}`);
    }
    const ciego = t.ciego[it.id as keyof typeof t.ciego];
    if (!ciego) die(`falta el resumen del punto ciego de la intencion ${it.id}`);
    filas.push(`| ${it.id} | \`${it.nombre}\` | ${pregunta} | \`${it.metodo_primario}\` | ${ciego} |`);
  }
  const cab = idioma === "es" ? "| # | Intención | La pregunta que responde | Método primario | Punto ciego que no cubre |\n|---|---|---|---|---|"
                              : "| # | Intent | The question it answers | Primary method | Blind spot it cannot cover |\n|---|---|---|---|---|";
  return [cab, ...filas].join("\n");
}

/** Los nombres de las fases, del documento de pipeline, con su numero. Si se renombra
 *  una fase, el diagrama del README la renombra con ella. */
function fases(): string[] {
  const md = readFileSync(PIPELINE, "utf8");
  const out: string[] = [];
  for (const m of md.matchAll(/^## (\d)\. ([^—\n]+)/gm)) out.push(`${m[1]} ${m[2].trim().toUpperCase()}`);
  if (out.length !== 7) die(`references/pipeline.md: se esperaban 7 fases y se leyeron ${out.length}`);
  return out;
}

/** El diagrama del pipeline, con los nombres de fase del documento. Se dibuja en
 *  serpentina: cuatro fases arriba, tres abajo, y el connector que cierra el camino.
 *  POR QUE con numeros: una fase sin su numero no se puede citar, y el pipeline se cita
 *  por numero ("las fases 0, 1 y 5 son las que la gente se salta"). */
function diagramaPipeline(idioma: Idioma): string {
  const f = fases();
  const fila1 = `${f[0]} ─▶ ${f[1]} ─▶ ${f[2]} ─▶ ${f[3]}`;
  const fila2 = `${f[6]} ◀─ ${f[5]} ◀─ ${f[4]}`;
  const col = fila1.length - 1;
  const puente = fila2 + " ◀─" + "─".repeat(Math.max(0, col - (fila2.length + 3))) + "┘";
  const u = idioma === "es" ? "intención" : "intent";
  const lineas = [
    ` ${u}`,
    " │",
    " ▼",
    ` ${fila1}`,
    " " + " ".repeat(col) + "│",
    ` ${puente}`,
  ].join("\n");
  // El diagrama va en un BLOQUE DE CODIGO, por el mismo motivo que el arbol: fuera de
  // un bloque, markdown lo renderiza en un parrafo con la fuente proporcional, y las
  // columnas del diagrama dejan de estar alineadas.
  return "```text\n" + lineas + "\n```";
}

/** La descripcion de un fichero, sacada de el mismo: el titulo de un .md, la primera
 *  linea del comentario de cabecera de un .ts, la nota de un .json. POR QUE: una
 *  descripcion escrita a mano en el generador seria una copia mas que puede quedar
 *  desactualizada; leerla del fichero hace que el arbol del README describa el repo. */
function descripcion(ruta: string, nombre: string): string {
  let d = "";
  if (nombre === "package.json") d = "los scripts";
  else if (nombre === "README.md") d = "esta pagina";
  else if (nombre === "LICENSE") d = "la licencia del repositorio";
  else if (nombre === "readme.es.txt") d = "la prosa en espanol de este README";
  else if (nombre === "readme.en.txt") d = "la prosa en ingles de este README";
  else if (nombre.endsWith(".md")) {
    d = readFileSync(ruta, "utf8").match(/^#\s+(.+)$/m)?.[1].trim() ?? "";
  } else if (nombre.endsWith(".ts")) {
    d = readFileSync(ruta, "utf8").match(/^\s*\*\s+(.+)$/m)?.[1].trim() ?? "";
    // El docblock repite el nombre del fichero ("gen-catalog.ts — genera..."). En el
    // arbol el nombre ya esta en la columna de la izquierda: repetirlo es ruido.
    d = d.replace(/^[A-Za-z0-9._-]+\.ts\s*[—–-]\s*/, "");
  } else if (nombre.endsWith(".json")) {
    try {
      const dato = JSON.parse(readFileSync(ruta, "utf8")) as Record<string, unknown>;
      const nota = typeof dato._nota === "string" ? dato._nota : "";
      d = (nota.split(/(?<=\.)\s/)[0] ?? "").trim();
    } catch {
      d = "";
    }
  }
  // Una descripcion truncada a media frase se lee como un fallo: se corta en la primera
  // palabra entera que quepa, y se marca con puntos suspensivos.
  const max = 62;
  if ([...d].length <= max) return d;
  const palabras = d.split(/\s+/);
  let out = "";
  for (const p of palabras) {
    if ([...(out + " " + p)].length > max) break;
    out = out ? `${out} ${p}` : p;
  }
  return `${out}…`;
}

/** El arbol del repositorio: los ficheros que existen, de verdad. */
function arbol(): string {
  type Entrada = { nombre: string; dir: boolean; desc: string; hijos?: Entrada[] };
  const IGNORAR = new Set([".git", "node_modules", ".tmp", "tmp", "dist", "out", "coverage"]);
  const construir = (dir: string, profundidad: number): Entrada[] => {
    const entradas = readdirSync(dir, { withFileTypes: true })
      .filter((e) => !e.name.startsWith(".") && !IGNORAR.has(e.name))
      // Los ficheros primero y los directorios despues: es como se lee un arbol.
      .sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? 1 : -1));
    return entradas.map((e) => {
      const ruta = join(dir, e.name);
      return {
        nombre: e.name,
        dir: e.isDirectory(),
        desc: e.isDirectory() ? "" : descripcion(ruta, e.name),
        hijos: e.isDirectory() && profundidad < 3 ? construir(ruta, profundidad + 1) : undefined,
      };
    });
  };
  const arbolRaiz = construir(REPO, 0);
  // el ancho de la columna de descripcion es el de la ETIQUETA mas larga de todo el
  // arbol. La etiqueta lleva el "/" de los directorios: medir el ancho con el nombre
  // desnudo descuadra una columna en cuanto un directorio pasa a ser el mas largo.
  let ancho = 0;
  const medir = (es: Entrada[]) =>
    es.forEach((e) => {
      ancho = Math.max(ancho, e.nombre.length + (e.dir ? 1 : 0));
      if (e.hijos) medir(e.hijos);
    });
  medir(arbolRaiz);
  const lineas: string[] = ["octm/"];
  const pintar = (es: Entrada[], prefijo: string) => {
    es.forEach((e, i) => {
      const ultimo = i === es.length - 1;
      const rama = ultimo ? "└─ " : "├─ ";
      const etiqueta = `${e.nombre}${e.dir ? "/" : ""}`;
      const sangria = " ".repeat(Math.max(0, ancho - etiqueta.length));
      lineas.push(`${prefijo}${rama}${etiqueta}${e.desc ? "  " + sangria + "  " + e.desc : ""}`);
      if (e.hijos?.length) pintar(e.hijos, `${prefijo}${ultimo ? "   " : "│  "}`);
    });
  };
  pintar(arbolRaiz, "");
  // El arbol va en un BLOQUE DE CODIGO. Fuera de un bloque, markdown lo renderiza en un
  // parrafo con la fuente proporcional del texto: los espacios multiples no alinean nada
  // y el arbol se ve roto aunque el texto sea perfecto. Asi estaba: salia como parrafo.
  return "```text\n" + lineas.join("\n") + "\n```";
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

/** Los comandos, desde package.json. */
function comandos(): string {
  const filas: string[] = [];
  for (const [nombre, cmd] of Object.entries(pkg.scripts)) filas.push(`| \`bun run ${nombre}\` | \`${cmd}\` |`);
  return ["| Comando | Lo que ejecuta |\n|---|---|", ...filas].join("\n");
}

/** Las referencias, con su enlace y su proposito. */
function referencias(idioma: Idioma): string {
  const dir = join(SKILL_DIR, "references");
  const t = I18N[idioma].ref;
  const filas: string[] = [];
  for (const archivo of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const desc = (t as Record<string, string>)[archivo];
    if (!desc) die(`falta la descripcion de la referencia ${archivo} en el idioma ${idioma}`);
    filas.push(`- [\`skills/octm/references/${archivo}\`](skills/octm/references/${archivo}) — ${desc}`);
  }
  return filas.join("\n");
}

// ------------------------------------------------------------------ ensamblado

/** El banner ASCII. Se lee del dato y se VALIDA antes de publicarlo.
 *
 *  POR QUE se valida: una caja de dibujo se sostiene en que TODAS sus lineas miden lo
 *  mismo. Un espacio de mas o de menos descuadra el marco, y el descuadre se ve en
 *  cualquier superficie que no sea el editor donde se escribio. Medido en el navegador
 *  real (Edge, con la pila monoespaciada que usa GitHub): las 40 lineas de la caja
 *  terminan en el MISMO pixel (927.14) y todos los glifos miden 6.609 px, asi que un
 *  marco bien cuadrado se ve recto.
 *
 *  POR QUE 80 columnas: es el maximo que fija el SOTA de los README con arte ASCII
 *  (asciiart.pro, lab.ascii y comparetexts coinciden: "target 80 columns or fewer",
 *  "keep it under 80 columns"). En un movil de 375px caben unas 47 con el padding del
 *  bloque, asi que por encima de eso hay scroll lateral: es el comportamiento normal de
 *  GitHub con cualquier bloque ancho, y el SOTA lo acepta para escritorio.
 */
function banner(): string {
  if (!existsSync(BANNER)) die("falta data/banner.txt");
  const txt = readFileSync(BANNER, "utf8").replace(/\r\n/g, "\n").replace(/\n+$/, "");
  const lineas = txt.split("\n");
  if (lineas.some((l) => l.includes("\t"))) die("el banner tiene tabuladores: la anchura del tab depende del editor");
  const esMarco = (l: string) => /^[┌┐├┤└┘─]+$/.test(l);
  const esCaja = (l: string) => !esMarco(l) && /^[│┌├└]/.test(l) && /[│┐┤┘]$/.test(l);
  const marcos = lineas.filter(esMarco);
  if (!marcos.length) die("el banner no tiene lineas de marco");
  const ancho = [...marcos[0]].length;
  for (const l of marcos) if ([...l].length !== ancho) die("las lineas de marco del banner no miden lo mismo: el marco quedaria torcido");
  for (const l of lineas.filter(esCaja))
    if ([...l].length !== ancho) die(`una linea de la caja del banner mide ${[...l].length} y el marco mide ${ancho}: el marco quedaria torcido`);
  const max = Math.max(...lineas.map((l) => [...l].length));
  if (max > 80) die(`el banner ocupa ${max} columnas y el maximo recomendado para un README es 80`);
  return "```text\n" + txt + "\n```";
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

function indice(seccionesEs: { titulo: string }[], seccionesEn: { titulo: string }[], slugsEs: string[], slugsEn: string[]): string {
  const linea = (titulo: string, s: string, nivel: string) => `${nivel}- [${titulo}](#${s})`;
  const bloque = (idioma: string, titulos: string[], slugs: string[]) => [
    linea(idioma, slug(idioma), "-"),
    ...titulos.map((t, i) => linea(t, slugs[i], "  ")),
  ];
  return ["## Índice", "", ...bloque("Español", seccionesEs.map((s) => s.titulo), slugsEs), ...bloque("English", seccionesEn.map((s) => s.titulo), slugsEn)].join("\n");
}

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
      .replace(/\{\{VERSION\}\}/g, pkg.version)
      .replace(/\{\{LICENCIA\}\}/g, pkg.license)
      .replace(/\{\{REPO\}\}/g, `https://github.com/${pkg.name === "octm" ? "nicourrutia98/octm" : pkg.name}`);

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
console.log(`gen-readme: README.md escrito (${salida.length} bytes, ${salida.split("\n").length} lineas)`);
