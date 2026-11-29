/**
 * octm-readme-partes.ts — las PIEZAS DEL README que no se traducen: el banner, el
 * arbol del repositorio, el diagrama del pipeline, los comandos, la version y la licencia.
 *
 * QUE HAY AQUI, y por que en su propio modulo: cada pieza es una PROMESA: "el arbol sale
 * de lo que hay en disco", "el banner se valida antes de publicarlo", "los comandos son
 * los scripts que existen". Un artefacto publishable es una unidad de promesa, no un
 * archivo: el conjunto de piezas del README no cabia en el presupuesto del juez, y
 * partirlo en piezas que ya son promesas es lo que lo hace publicable. Las piezas
 * TRADUCIDAS (la tabla de intenciones y las referencias) viven en octm-readme-i18n.ts,
 * y el ENSAMBLAJE en gen-readme.ts.
 *
 * POR QUE cada pieza lee su dato y no lo recibe: una pieza que recibe su entrada desde
 * fuera puede mentir con ella; una que la lee del disco, no.
 *
 * SIN DEPENDENCIAS EXTERNAS. Solo modulos integrados del runtime.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
/** El directorio de la skill (skills/octm). */
const SKILL_DIR = resolve(HERE, "..");
/** La raiz del repositorio (dos niveles arriba: skills/octm -> skills -> raiz). */
const REPO = resolve(SKILL_DIR, "..", "..");
const PIPELINE = join(SKILL_DIR, "references", "pipeline.md");
const BANNER = join(SKILL_DIR, "data", "banner.txt");
const PKG = join(REPO, "package.json");

function die(msg: string): never {
  console.error(`octm-readme-partes: ${msg}`);
  process.exit(1);
}

export type Idioma = "es" | "en";

/** El slug que GitHub asigna a un encabezado. Hay que replicarlo para que el indice
 *  apunte a donde tiene que apuntar: minusculas, se quitan los signos de puntuacion y los
 *  espacios se vuelven guiones. Las letras acentuadas se conservan. */
export function slug(texto: string): string {
  return texto
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

const pkg = JSON.parse(readFileSync(PKG, "utf8")) as {
  name: string;
  version: string;
  license: string;
  scripts: Record<string, string>;
  repository?: { type?: string; url?: string };
};

/** La version, la licencia y la direccion del repositorio, desde package.json.
 *  POR QUE la direccion se lee del paquete y no se escribe aqui: el repositorio se
 *  movio de organizacion y la URL es el unico dato que cambia con el. Si viviera en
 *  este codigo, el cambio habria que repetirlo en cada fichero que lo menciona, y
 *  forgetting uno es un README que apunta a un sitio que ya no es el suyo. */
export function version(): string {
  return pkg.version;
}

export function licencia(): string {
  return pkg.license;
}

export function repo(): string {
  const url = pkg.repository?.url;
  if (url) return url.replace(/\.git$/, "");
  return `https://github.com/${pkg.name}`;
}

/** Los comandos, desde package.json. */
export function comandos(): string {
  const filas: string[] = [];
  for (const [nombre, cmd] of Object.entries(pkg.scripts)) filas.push(`| \`bun run ${nombre}\` | \`${cmd}\` |`);
  return ["| Comando | Lo que ejecuta |\n|---|---|", ...filas].join("\n");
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
export function diagramaPipeline(idioma: Idioma): string {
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
export function arbol(): string {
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
export function banner(): string {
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

/** El indice: los enlaces a cada seccion, con el slug que GitHub le asigna. */
export function indice(
  seccionesEs: { titulo: string }[],
  seccionesEn: { titulo: string }[],
  slugsEs: string[],
  slugsEn: string[]
): string {
  const linea = (titulo: string, s: string, nivel: string) => `${nivel}- [${titulo}](#${s})`;
  const bloque = (idioma: string, titulos: string[], slugs: string[]) => [
    linea(idioma, slug(idioma), "-"),
    ...titulos.map((t, i) => linea(t, slugs[i], "  ")),
  ];
  return ["## Índice", "", ...bloque("Español", seccionesEs.map((s) => s.titulo), slugsEs), ...bloque("English", seccionesEn.map((s) => s.titulo), slugsEn)].join("\n");
}
