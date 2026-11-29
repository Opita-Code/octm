#!/usr/bin/env bun
/**
 * octm-aptitud.ts — VERIFICADOR DE LAS REGLAS DE APTITUD PARA EL JUEZ.
 *
 * QUE PROBLEMA RESUELVE. El juez juzga un artefacto contra UNA promesa. Cuando la
 * promesa no encaja con el artefacto, el veredicto de drift es CORRECTO aunque el codigo
 * este bien: no es un defecto del artefacto, es un defecto de la promesa. Medido el
 * 2026-11-23: el paquete de los diez patrones canonicos (P7a1) fue rechazado dos veces
 * con el mismo motivo, "el artefacto omite el comportamiento central: clasificar cada
 * coincidencia como DIRECTIVA o MENSION y poner en cuarentena solo la DIRECTIVA
 * bloqueante". El codigo estaba bien y el paquete estaba bien: lo que estaba mal era
 * que la spec pedia al artefacto de los patrones que implementara la clasificacion, que
 * vive en otro artefacto. Un juez que lee la promesa literal encuentra ese drift, con
 * razon.
 *
 * POR QUE un verificador MECANICO y no una regla escrita: una regla escrita la respeta
 * quien ya la conocia. Estas reglas se comprueban antes de gastar un judge call, que es
 * lo que hace que cuesten poco.
 *
 * LAS REGLAS QUE COMPRUEBA:
 *
 *   R1  PROMESA CONTENIDA. Cada artefacto declara su ALCANCE: la lista corta de lo que
 *       promete. Todo identificador que el alcance nombra (un id de patron como SEC-2,
 *       un simbolo de codigo como `DESTINO`) tiene que aparecer en el artefacto. Un
 *       alcance con mas de cinco entradas es una promesa que son varias: se parte.
 *
 *   R2  SIN SOLAPAMIENTO. Una linea de codigo no puede estar en dos artefactos: dos
 *       artefactos que se contradicen producen dos veredictos incompatibles sobre el
 *       mismo codigo, y el juez no puede saber cual es el bueno.
 *
 *   R3  SIN HUECOS. Todo archivo publicable del repositorio (documento, script,
 *       suite) tiene que estar cubierto por al menos un artefacto, o no lo juzga nadie.
 *
 *   R4  CODIGO QUE COMPILA. Un artefacto con un error de sintaxis no se puede juzgar
 *       por su comportamiento: el juez solo ve la forma. El juez lo dice ("los dobles
 *       comas invalidan el TypeScript presentado").
 *
 *   R5  PRESUPUESTO. El artefacto cabe en el presupuesto del juez (lo mide judge-fit).
 *
 * USO:
 *   bun run skills/octm/scripts/octm-aptitud.ts --plan skills/octm/data/publish-plan.json
 *
 * Sale con codigo 1 si alguna regla falla. Un plan que no pasa esto no se publica.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { armarPiezasDetalle, evaluar, resolver, SKILL_DIR, type Pieza } from "./judge-fit.ts";

type Plan = {
  /**
   * Archivos que son el CONJUNTO de otros y no se juzgan por separado, con su motivo.
   * POR QUE existe: el corredor de un sistema de modulos no tiene reglas propias, es
   * la suma de las de los modulos, que se juzgan por separado. Juzgarlo por separado
   * obligaria a incluir en su artefacto los modulos que invoca, y el conjunto no cabe
   * en el presupuesto del juez. Declararlo es mejor que dejar un hueco en silencio.
   */
  conjunto?: Array<{ archivo: string; motivo: string }>;
  artefactos: Array<{
    id: string;
    vibe_case: string;
    archivos?: string[];
    partir?: Array<{ archivo: string; marcas: string; solo?: string[] }>;
    patrones?: { archivo: string; ids: string[] };
    /** Lo que el artefacto promete. El verificador lo contrasta con el artefacto. */
    alcance: string[];
    spec: string;
    tareas: Array<{ id: string; description: string }>;
  }>;
};

/** Maximo de entradas de alcance: una promesa, un artefacto. */
export const MAX_ENTRADAS_ALCANCE = 5;

/**
 * Lineas que NO cuentan para el solapamiento. Son el molde de todo script y de toda
 * tabla: que dos artefactos compartan un import no es un defecto, es que hay dos
 * artefactos. Lo que si es un defecto es que compartan CODIGO PROPIO.
 *
 * POR QUE el molde incluye las declaraciones de una linea: "const HERE = ..." aparece
 * en todos los scripts, y si contara, cada artefacto solaparia con todos los demas y
 * la regla no distinguiria nada.
 */
const MOLDE = [
  /^import /, /^export \{/, /^} from "/, /^\s*process\.exit\(/, /^\s*\} catch \(/,
  /^\s*\}\s*$/, /^\s*\{\s*$/, /^\s*return /, /^\s*const \w+ = \(/, /^\s*const \w+: \w+ = /,
  /^\s*for \(const /, /^\s*if \(/, /^\s*else /, /^\s*try \{/, /^\s*\/\//, /^\s*\*\//,
  /^\s*\/\*\*?$/, /^\s*$/, /^\|[-| ]*\|$/, /^#!/, /^\s*\];$/, /^\s*\];?\s*$/,
  /^\s*const \w+ = new /, /^\s*const \w+ = dirname/, /^\s*const \w+ = resolve/,
  /^\s*const \w+ = join/, /^\s*const \w+: \w+\[\] = \[\]/, /^\s*const \w+ = readFileSync/,
  /^\s*const \w+ = process\.argv/, /^\s*const \w+ = existsSync/, /^\s*const \w+ = writeFileSync/,
  /^=====/, /^\s*\}\)\);?$/, /^\s*\}\);?$/,
  // los CAMPOS de un tipo: dos tipos distintos declaran el mismo campo con el mismo
  // texto ("elevaConDirectiva?: boolean;") y no es codigo compartido.
  /^\s*[A-Za-z_][A-Za-z0-9_]*\??:\s*[^;]+;\s*$/,
];

/**
 * Extrae los identificadores que un alcance nombra.
 *
 * POR QUE los tres patrones: los ids CON guion (OP-1, SEC-2, TOOL-2) son inequivocos;
 * los ids PLANOS (L14, I10, I11) tambien son inequivocos porque son una letra mayuscula
 * seguida de digitos, y son los que numeran las reglas del linter y las intenciones de
 * la matriz; y los simbolos de codigo van entre backticks, por convencion de escritura.
 */
export function identificadoresDe(alcance: string[]): string[] {
  const vistos = new Set<string>();
  for (const a of alcance) {
    // ids de patron o de regla con guion: OP-1, SEC-2, TOOL-2
    for (const m of a.matchAll(/\b[A-Z]{1,3}-\d{1,2}\b/g)) vistos.add(m[0]);
    // ids planos: L14, I10, I11 (una letra mayuscula seguida de digitos)
    for (const m of a.matchAll(/\b[A-Z]\d{1,3}\b/g)) vistos.add(m[0]);
    // simbolos de codigo: van entre backticks, por convencion de escritura
    for (const m of a.matchAll(/`([A-Za-z_][A-Za-z0-9_]*)`/g)) vistos.add(m[1]);
  }
  return [...vistos].sort();
}

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/** Los archivos publicables del repositorio: los que tienen que estar cubiertos. */
export function publicables(): string[] {
  const out: string[] = ["SKILL.md"];
  for (const d of ["references", "scripts"]) {
    const dir = join(SKILL_DIR, d);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (![".md", ".ts"].includes(extname(f))) continue;
      out.push(`${d}/${f}`);
    }
  }
  const dirTests = resolve(SKILL_DIR, "..", "..", "tests");
  if (existsSync(dirTests))
    for (const f of readdirSync(dirTests)) if (extname(f) === ".ts") out.push(`../tests/${f}`);
  return out;
}

/** Normaliza una linea para comparar entre artefactos. */
function clave(linea: string): string {
  return linea.replace(/\s+/g, " ").trim();
}

/** Una linea cuenta como codigo propio si no es molde. */
function esCodigo(linea: string): boolean {
  const c = clave(linea);
  if (c.length < 25) return false;
  if (MOLDE.some((re) => re.test(linea))) return false;
  return true;
}

const planPath = arg("--plan");
if (!planPath || !existsSync(planPath)) {
  console.error("octm-aptitud: falta --plan <plan.json>");
  process.exit(2);
}
const plan = JSON.parse(readFileSync(planPath, "utf8")) as Plan;

const problemas: string[] = [];
const avisos: string[] = [];

// R0 — los identificadores de artefacto son unicos. POR QUE: dos artefactos con el
// mismo id se pisan en el manifiesto y el segundo borra al primero en silencio: el
// paquete se escribe dos veces en el mismo archivo y se publica el equivocado.
const vistos = new Set<string>();
for (const a of plan.artefactos) {
  if (vistos.has(a.id)) problemas.push(`R0 id duplicado: ${a.id} aparece dos veces en el plan`);
  vistos.add(a.id);
}

const textos = new Map<string, string>();
const desglose = new Map<string, Map<string, string[]>>();
const piezasPorArtefacto = new Map<string, Pieza[]>();

for (const a of plan.artefactos) {
  const piezas: Pieza[] = [];
  for (const f of a.archivos ?? []) piezas.push({ tipo: "archivo", archivo: f });
  for (const f of a.partir ?? []) piezas.push({ tipo: "marcas", archivo: f.archivo, marcas: f.marcas, solo: f.solo });
  if (a.patrones) piezas.push({ tipo: "patrones", archivo: a.patrones.archivo, ids: a.patrones.ids });
  piezasPorArtefacto.set(a.id, piezas);

  let texto: string;
  try {
    const armado = armarPiezasDetalle(piezas);
    texto = armado.texto;
    desglose.set(a.id, armado.porArchivo);
  } catch (e) {
    problemas.push(`${a.id}: no se pudo armar el artefacto: ${String(e).slice(0, 140)}`);
    continue;
  }
  textos.set(a.id, texto);

  // R1 — la promesa contenida
  const alcance = a.alcance ?? [];
  if (!alcance.length) {
    problemas.push(`R1 ${a.id}: el artefacto no declara alcance (que promete). Sin alcance no hay forma de saber si la promesa cabe en el artefacto.`);
  } else {
    if (alcance.length > MAX_ENTRADAS_ALCANCE)
      problemas.push(`R1 ${a.id}: el alcance tiene ${alcance.length} entradas y el maximo es ${MAX_ENTRADAS_ALCANCE}. Una promesa con muchas partes son varias promesas: parte el artefacto.`);
    const faltan = identificadoresDe(alcance).filter((id) => !texto.includes(id));
    if (faltan.length)
      problemas.push(
        `R1 ${a.id}: el alcance nombra ${faltan.map((x) => `"${x}"`).join(", ")} y el artefacto NO lo contiene. O el alcance promete algo que vive en otro artefacto (acota el alcance), o al artefacto le falta el simbolo (corrige el codigo).`
      );
  }

  // R5 — presupuesto
  const apt = evaluar(a.id, texto);
  if (!apt.apto) problemas.push(`R5 ${a.id}: ${apt.motivo}`);

  // R4 — el codigo tiene que compilar. Para un artefacto armado por piezas se verifica
  // el ARCHIVO FUENTE: un fragmento aislado puede no ser un programa, pero el archivo
  // del que sale tiene que ser TypeScript valido. TODAS las piezas se verifican, no
  // solo las de archivo completo: si el archivo fuente no compila, ninguna particion
  // suya es juzgable, y el juez solo veria la forma.
  const fuentes = new Set<string>();
  for (const p of piezas) {
    if (p.tipo === "patrones" || p.tipo === "archivo" || p.tipo === "marcas") fuentes.add(p.archivo);
  }
  for (const f of fuentes) {
    if (!f.endsWith(".ts")) continue;
    const fuente = readFileSync(resolver(f), "utf8");
    try {
      new Bun.Transpiler({ loader: "tsx" }).transformSync(fuente);
    } catch (e) {
      problemas.push(`R4 ${a.id}: ${basename(f)} no compila: ${String(e).slice(0, 140)}`);
    }
  }
}

// R2 — sin solapamiento de codigo propio.
// La comparacion es POR ARCHIVO FUENTE: dos archivos distintos pueden tener la misma
// linea sin que eso sea un defecto (son dos implementaciones paralelas del mismo patron),
// pero la misma linea del mismo archivo en dos artefactos SI es codigo duplicado que se
// juzga dos veces, y dos artefactos que se contradicen dan dos veredictos incompatibles.
const duenno = new Map<string, Set<string>>();
for (const [id, porArchivo] of desglose) {
  for (const [archivo, lineas] of porArchivo) {
    for (const linea of lineas) {
      if (!esCodigo(linea)) continue;
      const c = clave(linea);
      const claveCompleta = `${archivo}\u0000${c}`;
      if (!duenno.has(claveCompleta)) duenno.set(claveCompleta, new Set());
      duenno.get(claveCompleta)!.add(id);
    }
  }
}
for (const [claveCompleta, ids] of duenno) {
  if (ids.size > 1) {
    const [archivo, linea] = claveCompleta.split("\u0000");
    problemas.push(`R2 solapamiento: en ${archivo}, "${linea.slice(0, 90)}" aparece en ${[...ids].join(" y ")}`);
  }
}

// R3 — sin huecos
const cubiertos = new Set<string>();
for (const piezas of piezasPorArtefacto.values())
  for (const p of piezas) {
    cubiertos.add(p.archivo);
    cubiertos.add(p.archivo.replace(/^(\.\.\/)+/, ""));
  }
const conjuntos = new Map((plan.conjunto ?? []).map((c) => [c.archivo.replace(/^(\.\.\/)+/, ""), c.motivo]));
for (const f of publicables()) {
  const rel = f.replace(/^(\.\.\/)+/, "");
  if (conjuntos.has(rel)) continue;
  if (!cubiertos.has(rel) && !cubiertos.has(f)) problemas.push(`R3 hueco: ${rel} no lo cubre ningun artefacto (nadie lo juzga)`);
}

// --- reporte ---
console.log(`octm-aptitud: ${plan.artefactos.length} artefactos, ${textos.size} armados\n`);
for (const a of plan.artefactos) {
  const t = textos.get(a.id);
  if (!t) continue;
  const apt = evaluar(a.id, t);
  console.log(
    `  ${a.id.padEnd(20)} ${String(apt.bytes).padStart(6)}b ~${String(apt.tokens).padStart(5)} tok  alcance ${(a.alcance ?? []).length} entrada(s), ${identificadoresDe(a.alcance ?? []).length} identificador(es)`
  );
}

console.log("");
for (const p of problemas) console.log(`ERROR  ${p}`);
for (const a of avisos) console.log(`aviso  ${a}`);
if ((plan.conjeto ?? []).length)
  console.log(
    `\nconjunto (no se juzga por separado, con su motivo):\n${(plan.conjunto ?? [])
      .map((c) => `  ${c.archivo}: ${c.motivo}`)
      .join("\n")}`
  );
console.log(`\noctm-aptitud: ${problemas.length} error(es), ${avisos.length} aviso(s).`);
if (problemas.length) {
  console.log("Un plan que no pasa esto NO se publica.");
  process.exit(1);
}
process.exit(0);
