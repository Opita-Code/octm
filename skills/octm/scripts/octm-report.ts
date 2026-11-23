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
 * USO:
 *   bun run skills/octm/scripts/octm-report.ts --signals <senales.json> [--out <reporte.md>]
 *   bun run skills/octm/scripts/octm-report.ts --plantilla          # imprime el esqueleto de senales
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(HERE, "..");
const INTENTS = join(SKILL_DIR, "data", "intents.json");

type Intent = { id: string; nombre: string; criterio_salida: string; punto_ciego: string };
type Signals = {
  fecha?: string;
  artefacto_logico?: string;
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
        judge_calls: 0,
        budget_judge_calls: 1,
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

const byId = new Map(intents.map((i) => [i.id, i]));
const seen = new Set<string>();
const rows: string[] = [];
const huecos: string[] = [];
let degradationCount = 0;

for (const it of signals.intenciones ?? []) {
  const def = byId.get(it.id);
  if (!def) {
    huecos.push(`intencion desconocida en las senales: ${it.id}`);
    continue;
  }
  seen.add(it.id);
  if (it.estado === "no_cubierta") {
    huecos.push(`${it.id} (${def.nombre}) no cubierta${it.motivo ? `: ${it.motivo}` : " SIN MOTIVO"}`);
  } else if (it.estado === "degradada") {
    degradationCount++;
    huecos.push(`${it.id} (${def.nombre}) degradada${it.motivo ? `: ${it.motivo}` : ""}`);
  }
  rows.push(`| ${it.id} | ${def.nombre} | ${it.estado} | ${(it.senal ?? it.motivo ?? "").replace(/\|/g, "\\|")} | ${def.criterio_salida} |`);
}

for (const i of intents) {
  if (!seen.has(i.id)) huecos.push(`${i.id} (${i.nombre}) no aparece en las senales`);
}

const judgeCalls = signals.judge_calls ?? 0;
const budget = signals.budget_judge_calls ?? 1;
const overBudget = judgeCalls > budget;

const md: string[] = [];
md.push(`# Reporte de ronda — ${signals.artefacto_logico ?? "sin artefacto"}`);
md.push("");
md.push(`Fecha: ${signals.fecha ?? "sin fecha"}`);
md.push("");
md.push("| Intencion | Nombre | Estado | Senal | Criterio de salida |");
md.push("|---|---|---|---|---|");
md.push(...rows);
md.push("");
md.push("## Veredicto de salida");
md.push("");
md.push(`- Judge calls: ${judgeCalls} de un presupuesto de ${budget} (un judge call por artefacto logico). ${overBudget ? "**EXCEDIDO**" : "Dentro de presupuesto."}`);
if (signals.herramientas_ausentes?.length) md.push(`- Herramientas ausentes: ${signals.herramientas_ausentes.join(", ")}.`);
md.push(`- Intenciones degradadas: ${degradationCount}.`);
md.push(`- Huecos declarados: ${huecos.length}.`);
md.push("");
if (huecos.length) {
  md.push("### Huecos (cada uno con su motivo, o la ronda no es defendible)");
  md.push("");
  for (const h of huecos) md.push(`- ${h}`);
  md.push("");
}
md.push(overBudget || huecos.some((h) => h.includes("SIN MOTIVO")) ? "**La ronda NO cierra.**" : "**La ronda cierra** si no hay huecos sin motivo y el presupuesto de la capa juzgada se respeta.");

const out = arg("--out");
if (out) {
  writeFileSync(out, md.join("\n") + "\n", "utf8");
  console.log(`octm-report: escrito en ${out}`);
} else {
  console.log(md.join("\n"));
}
process.exit(overBudget ? 1 : 0);
