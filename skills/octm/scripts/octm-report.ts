#!/usr/bin/env bun
/**
 * octm-report.ts — convierte las senales de una ronda en un veredicto de salida verificable.
 *
 * POR QUE: el criterio de salida de cada intencion esta escrito ANTES de ejecutar (ver data/intents.json).
 * Al final de la ronda, lo que se cierra no es "el agente dijo que sale bien" sino una tabla donde cada
 * intencion esta marcada como cubierta, degradada o no cubierta CON SU MOTIVO, y el consumo de la capa
 * juzgada cabe en el presupuesto de un judge call por artefacto logico. Una intencion no cubierta sin
 * motivo es un hueco silencioso: esto los hace explicitos.
 *
 * REGLA DURA: el presupuesto NO se declara, se DERIVA. Es el numero de artefactos logicos de la ronda
 * por UN judge call por artefacto logico. Un campo que el usuario puede escribir a mano no es un
 * presupuesto: es una intencion. Si el archivo trae un budget_judge_calls que no cuadra con el derivado,
 * se reporta como discrepancia en vez de adoptarlo en silencio.
 *
 * USO:
 *   bun run skills/octm/scripts/octm-report.ts --signals <senales.json> [--out <reporte.md>]
 *   bun run skills/octm/scripts/octm-report.ts --plantilla          # imprime el esqueleto de senales
 *
 * DEPENDENCIAS: ninguna externa. Los unicos imports son modulos integrados del runtime
 * (node:fs, node:path, node:url): no se instalan, no se versionan y no pueden romperse.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(HERE, "..");
const INTENTS = join(SKILL_DIR, "data", "intents.json");

/** Regla dura del metodo: un judge call por artefacto logico, nunca por archivo. */
const MAX_JUDGE_CALLS_POR_ARTEFACTO = 1;

type Intent = { id: string; nombre: string; criterio_salida: string; punto_ciego: string };
type Signals = {
  fecha?: string;
  artefacto_logico?: string;
  artefactos_logicos?: number;
  judge_calls?: number;
  budget_judge_calls?: number;
  herramientas_ausentes?: string[];
  intenciones?: Array<{ id: string; estado: "cubierta" | "degradada" | "no_cubierta"; senal?: string; motivo?: string }>;
};

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

if (process.argv.includes("--plantilla")) {
  const intents = (JSON.parse(readFileSync(INTENTS, "utf8")) as { intenciones: Intent[] }).intenciones;
  console.log(
    JSON.stringify(
      {
        fecha: "AAAA-MM-DD",
        artefacto_logico: "SKILL.md",
        artefactos_logicos: 1,
        judge_calls: 0,
        herramientas_ausentes: [],
        intenciones: intents.map((i) => ({ id: i.id, estado: "cubierta", senal: "", motivo: "" })),
      },
      null,
      2
    )
  );
  process.exit(0);
}

const signalsPath = arg("--signals");
if (!signalsPath || !existsSync(signalsPath)) {
  console.error("octm-report: falta --signals <archivo.json> (usa --plantilla para ver el esqueleto)");
  process.exit(1);
}

const intents = (JSON.parse(readFileSync(INTENTS, "utf8")) as { intenciones: Intent[] }).intenciones;
const signals = JSON.parse(readFileSync(signalsPath, "utf8")) as Signals;

const porId = new Map((signals.intenciones ?? []).map((it) => [it.id, it]));
const declaradas = new Set((signals.intenciones ?? []).map((it) => it.id));

const rows: string[] = [];
const huecos: string[] = [];
let degradationCount = 0;
let coveredCount = 0;

// TODAS las intenciones de la matriz entran en la tabla, incluidas las que las senales no mencionan:
// una intencion ausente es un hueco, no una fila que se puede omitir en silencio.
for (const def of intents) {
  const it = porId.get(def.id);
  const celda = (estado: string, texto: string) =>
    `| ${def.id} | ${def.nombre} | ${estado} | ${texto.replace(/\|/g, "\\|")} | ${def.criterio_salida} |`;

  if (!it) {
    const motivo = "SIN MOTIVO: la intencion no aparece en las senales de la ronda";
    huecos.push(`${def.id} (${def.nombre}) no cubierta: ${motivo}`);
    rows.push(celda("no_cubierta", motivo));
    continue;
  }

  if (it.estado === "no_cubierta") {
    const motivo = it.motivo?.trim() ? it.motivo.trim() : "SIN MOTIVO";
    huecos.push(`${def.id} (${def.nombre}) no cubierta: ${motivo}`);
    rows.push(celda("no_cubierta", motivo));
  } else if (it.estado === "degradada") {
    degradationCount++;
    // una degradada sin motivo no explica que se perdio: bloquea el cierre igual que un hueco.
    const motivo = it.motivo?.trim() ? it.motivo.trim() : "SIN MOTIVO";
    huecos.push(`${def.id} (${def.nombre}) degradada: ${motivo}`);
    rows.push(celda("degradada", (it.senal ?? "").trim() || motivo));
  } else {
    const senal = (it.senal ?? "").trim();
    if (!senal) {
      // declarada cubierta pero sin senal que la respalde: es un hueco sin motivo, no una cobertura.
      huecos.push(`${def.id} (${def.nombre}) declarada cubierta sin senal: SIN MOTIVO`);
      rows.push(celda("cubierta", "SIN MOTIVO: declarada cubierta pero sin senal que la respalde"));
    } else {
      coveredCount++;
      rows.push(celda("cubierta", senal));
    }
  }
}

// intenciones en las senales que no existen en la matriz: son un error del archivo de senales.
for (const id of declaradas) {
  if (!intents.some((i) => i.id === id)) huecos.push(`intencion desconocida en las senales: ${id}`);
}

const artefactos = signals.artefactos_logicos ?? 1;
const budget = artefactos * MAX_JUDGE_CALLS_POR_ARTEFACTO;
const judgeCalls = signals.judge_calls ?? 0;
const overBudget = judgeCalls > budget;

// El budget declarado en el archivo se compara con el derivado, no se adopta.
if (signals.budget_judge_calls !== undefined && signals.budget_judge_calls !== budget) {
  huecos.push(
    `presupuesto declarado (${signals.budget_judge_calls}) distinto del derivado (${artefactos} artefacto(s) logico(s) x ${MAX_JUDGE_CALLS_POR_ARTEFACTO} judge call = ${budget}): manda el derivado`
  );
}

// LA REGLA DE CIERRE. Una ronda cierra solo si TODAS las intenciones definidas estan
// cubiertas con su senal. Tres estados, tres reglas:
//   - no cubierta o ausente, CON o SIN motivo: NO cierra. El motivo explica que se
//     perdio, no convierte la perdida en cobertura: una ronda con una intencion sin
//     cubrir esta incompleta, y una ronda incompleta no se declara cerrada.
//   - degradada SIN motivo: NO cierra (no explica que se perdio).
//   - degradada CON motivo: cierra DEGRADADA. La degradacion es parte del metodo
//     (que se pierde cuando falta una herramienta), pero no es cobertura plena y el
//     reporte lo dice, para que nadie lo lea como un cierre limpio.
//   - presupuesto de judge calls excedido: NO cierra.
const sinMotivo = huecos.some((h) => h.includes("SIN MOTIVO"));
const noCubiertas = huecos.filter((h) => h.includes("no cubierta")).length;
const degradadas = huecos.filter((h) => h.includes("degradada")).length;
const noCierra = overBudget || sinMotivo || noCubiertas > 0;
const cierraDegradada = !noCierra && degradadas > 0;

const md: string[] = [];
md.push(`# Reporte de ronda — ${signals.artefacto_logico ?? "sin artefacto"}`);
md.push("");
md.push(`Fecha: ${signals.fecha ?? "sin fecha"}`);
md.push("");
md.push(`| Intencion | Nombre | Estado | Senal | Criterio de salida |`);
md.push(`|---|---|---|---|---|`);
md.push(...rows);
md.push("");
md.push("## Veredicto de salida");
md.push("");
md.push(`- Judge calls: ${judgeCalls} de un presupuesto DERIVADO de ${budget} (${artefactos} artefacto(s) logico(s) x ${MAX_JUDGE_CALLS_POR_ARTEFACTO} judge call por artefacto). ${overBudget ? "**EXCEDIDO**" : "Dentro de presupuesto."}`);
md.push(`- Intenciones cubiertas: ${coveredCount} · degradadas: ${degradationCount} · no cubiertas o ausentes: ${rows.length - coveredCount - degradationCount}.`);
if (signals.herramientas_ausentes?.length) md.push(`- Herramientas ausentes: ${signals.herramientas_ausentes.join(", ")}.`);
md.push(`- Huecos declarados: ${huecos.length}.`);
md.push("");
if (huecos.length) {
  md.push("### Huecos (cada uno con su motivo, o la ronda no es defendible)");
  md.push("");
  for (const h of huecos) md.push(`- ${h}`);
  md.push("");
}
md.push(
  noCierra
    ? "**La ronda NO cierra.**"
    : cierraDegradada
      ? `**La ronda cierra DEGRADADA:** ${degradadas} intencion(es) con su motivo. No es cobertura plena: la capa degradada queda explicita y no se lee como un cierre limpio.`
      : "**La ronda cierra:** todas las intenciones definidas estan cubiertas con su senal y el presupuesto de la capa juzgada se respeta."
);

const out = arg("--out");
if (out) {
  writeFileSync(out, md.join("\n") + "\n", "utf8");
  console.log(`octm-report: escrito en ${out}`);
} else {
  console.log(md.join("\n"));
}
process.exit(noCierra ? 1 : 0);
