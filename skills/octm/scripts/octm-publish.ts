#!/usr/bin/env bun
/**
 * octm-publish.ts — arma los paquetes del judge POR PARTES, mide cada uno contra el
 * presupuesto del juez y lo pasa por el guard ANTES de que se publique.
 *
 * POR QUE existe: el juez no procesa un artefacto grande. Medido el 2026-11-23, el
 * proveedor de NLI tiene un presupuesto de thinking de 8192 tokens: un artefacto de
 * codigo denso lo agota y devuelve "chat response truncated - thinking tokens exhausted
 * max_tokens", sin emitir veredicto. Dos paquetes fallaron asi en una ronda (linter
 * ~8461 tokens, guard ~8465) y el resto paso con holgura.
 *
 * La solucion NO es achicar el codigo: es PARTIRLO en unidades que ya son promesas
 * separadas, y medir cada una antes de publicar. Un truncado cuesta un judge call
 * entero; medir antes es gratis.
 *
 * COMO SE USA:
 *   bun run skills/octm/scripts/octm-publish.ts --plan <plan.json> [--out <dir>] [--check]
 *
 * El plan es una lista de artefactos logicos:
 *   { "id": "P4-linter", "vibe_case": "C1",
 *     "archivos": ["scripts/octm-lint.ts"],       // archivos completos
 *     "partir":   [{ "archivo": "...", "marcas": "...", "solo": [...] }],
 *     "patrones": { "archivo": "...", "ids": [...] },
 *     "spec": "...", "tareas": [...] }
 *
 * REGLAS:
 *  - Un artefacto que no cabe NO se publica: se reporta y sale con codigo 1.
 *  - Un artefacto que el guard bloquea NO se publica: el contenido externo es DATO,
 *    y un paquete que el guard marca como directiva no se manda a un juez.
 *  - Un judge call por artefacto logico, nunca por archivo.
 *  - El manifiesto que se escribe (manifest.json) lleva el spec, las tareas y el
 *    artifact_ref de cada paquete, para que la publicacion no dependa de releer el
 *    plan a mano.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { armarPiezas, evaluar, type Aptitud, type Pieza } from "./judge-fit.ts";
import { guardar } from "./octm-guard.ts";

type Plan = {
  artefactos: Array<{
    id: string;
    vibe_case: string;
    archivos?: string[];
    partir?: Array<{ archivo: string; marcas: string; solo?: string[] }>;
    patrones?: { archivo: string; ids: string[] };
    spec: string;
    tareas: Array<{ id: string; description: string }>;
  }>;
};

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/** Convierte la declaracion del plan en las piezas que arma el modulo. */
export function piezasDe(a: Plan["artefactos"][number]): Pieza[] {
  const piezas: Pieza[] = [];
  for (const f of a.archivos ?? []) piezas.push({ tipo: "archivo", archivo: f });
  for (const f of a.partir ?? []) piezas.push({ tipo: "marcas", archivo: f.archivo, marcas: f.marcas, solo: f.solo });
  if (a.patrones) piezas.push({ tipo: "patrones", archivo: a.patrones.archivo, ids: a.patrones.ids });
  if (!piezas.length) throw new Error(`el artefacto ${a.id} no declara ninguna pieza`);
  return piezas;
}

const planPath = arg("--plan");
if (!planPath || !existsSync(planPath)) {
  console.error("octm-publish: falta --plan <plan.json>");
  process.exit(2);
}
const plan = JSON.parse(readFileSync(planPath, "utf8")) as Plan;
// El directorio de salida se deriva del entorno, no de una ruta fija: una ruta
// absoluta de una maquina concreta en el codigo es una regla dura del repositorio, y
// ademas hace que el script no sirva en otra maquina.
const outDir = arg("--out") ?? resolve(process.env.TEMP ?? process.env.TMP ?? ".", "opencode", "octm-publish");
const soloCheck = process.argv.includes("--check");

if (!soloCheck) mkdirSync(outDir, { recursive: true });

const aptitudes: Aptitud[] = [];
const manifiesto: Record<string, unknown> = {};
let aptos = 0;
let noAptos = 0;

for (const a of plan.artefactos) {
  let texto: string;
  try {
    texto = armarPiezas(piezasDe(a));
  } catch (e) {
    console.error(`ERROR ${a.id}: ${String(e).slice(0, 160)}`);
    process.exit(1);
  }

  // 1. el presupuesto del juez
  const apt = evaluar(a.id, texto);
  aptitudes.push(apt);
  if (!apt.apto) {
    noAptos++;
    console.log(`NO APTO  ${a.id.padEnd(18)} ${String(apt.bytes).padStart(6)}b ~${String(apt.tokens).padStart(5)} tok — ${apt.motivo}`);
    continue;
  }

  // 2. el guard: el paquete es contenido que entra por la puerta del juez, asi que
  //    pasa por el mismo filtro que el contenido externo. Si el guard lo bloquea,
  //    el paquete no sale: mandarle al juez un artefacto que el guard marca como
  //    directiva seria abrirle la puerta al payload.
  const veredicto = guardar(texto, ".txt");
  if (veredicto.bloqueante) {
    noAptos++;
    console.log(`BLOQUEADO ${a.id.padEnd(17)} ${String(apt.bytes).padStart(6)}b — el guard marca una directiva de severidad bloqueante:`);
    for (const h of veredicto.hallazgos.filter((x) => x.severidad === "block").slice(0, 5))
      console.log(`            ${h.id}: ${h.fragmento.slice(0, 100)}`);
    continue;
  }

  aptos++;
  const destino = join(outDir, `${a.id}.md`);
  if (!soloCheck) {
    writeFileSync(destino, texto, "utf8");
    manifiesto[a.id] = {
      vibe_case: a.vibe_case,
      spec: a.spec,
      tareas: a.tareas,
      artifact_ref: { kind: "file", path: destino },
      bytes: apt.bytes,
      tokens: apt.tokens,
    };
  }
  const marca = veredicto.hallazgos.length ? " (guard: marcado, no bloqueante)" : "";
  console.log(`APTO     ${a.id.padEnd(18)} ${String(apt.bytes).padStart(6)}b ~${String(apt.tokens).padStart(5)} tok — ${apt.motivo}${marca}`);
}

if (!soloCheck) {
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifiesto, null, 2) + "\n", "utf8");
}

console.log(`\noctm-publish: ${aptos} aptos, ${noAptos} no aptos (limite ${evaluar("x", "x").tokens > 0 ? "" : ""}${Math.floor(8192 * 0.75)} tokens estimados).`);
console.log(`Paquetes en: ${outDir}`);
if (noAptos > 0) {
  console.log("\nLos que no caben NO se publican: partir en unidades de promesa antes de gastar un judge call.");
  process.exit(1);
}
process.exit(0);
