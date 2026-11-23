#!/usr/bin/env bun
/**
 * gen-security.ts — escribe el bloque de amenazas de references/security.md desde el dato.
 *
 * POR QUE generado: si el documento de seguridad se escribe a mano, el dato y la prosa
 * divergen en silencio y el linter (regla L15) falla por un detalle, no por el diseno.
 * Al generarlo desde data/security-baseline.json la divergencia es imposible.
 *
 * USO:
 *   bun run skills/octm/scripts/gen-security.ts           # escribe el documento
 *   bun run skills/octm/scripts/gen-security.ts --check   # solo verifica que este sincronizado (exit 1 si no)
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(HERE, "..");
const DATOS = join(SKILL_DIR, "data", "security-baseline.json");
const DOC = join(SKILL_DIR, "references", "security.md");
const INICIO = "<!-- amenazas:start -->";
const FIN = "<!-- amenazas:end -->";

type Amenaza = {
  id: string;
  nombre: string;
  marco: string;
  clase: string;
  intencion: string;
  metodo: string;
  guard: string;
  senal: string;
  punto_ciego: string;
  criterio_salida: string;
  cubierta: boolean;
};

type Base = { amenazas: Amenaza[]; marcos: Array<{ id: string; nombre: string; url: string; tier: number }> };

function bloque(base: Base): string {
  const nombres = new Map(base.marcos.map((m) => [m.id, m.nombre]));
  const out: string[] = [];
  for (const a of base.amenazas) {
    out.push(`## ${a.id} — ${a.nombre}`);
    out.push("");
    out.push(`- **Marco:** ${nombres.get(a.marco) ?? a.marco}`);
    out.push(`- **Clase:** ${a.clase}`);
    out.push(`- **Intencion que la cubre:** \`${a.intencion}\``);
    out.push(`- **Metodo:** ${a.metodo}`);
    out.push(`- **Guard:** ${a.guard}`);
    out.push(`- **Senal:** ${a.senal}`);
    out.push(`- **Punto ciego:** ${a.punto_ciego}`);
    out.push(`- **Criterio de salida:** ${a.criterio_salida}`);
    out.push(`- **Cobertura:** ${a.cubierta ? "CUBIERTA" : "NO CUBIERTA"}`);
    out.push("");
  }
  return out.join("\n");
}

const base = JSON.parse(readFileSync(DATOS, "utf8")) as Base;
const generado = bloque(base);

if (process.argv.includes("--check")) {
  const doc = readFileSync(DOC, "utf8");
  const i = doc.indexOf(INICIO);
  const j = doc.indexOf(FIN);
  if (i < 0 || j < 0) {
    console.error("gen-security: faltan los marcadores amenazas:start / amenazas:end en references/security.md");
    process.exit(1);
  }
  const actual = doc.slice(i + INICIO.length, j).trim();
  if (actual !== generado.trim()) {
    console.error("gen-security: el bloque de amenazas esta desincronizado con data/security-baseline.json (corre `bun run security`)");
    process.exit(1);
  }
  console.log("gen-security: el bloque de amenazas esta sincronizado.");
  process.exit(0);
}

const doc = readFileSync(DOC, "utf8");
const i = doc.indexOf(INICIO);
const j = doc.indexOf(FIN);
if (i < 0 || j < 0) {
  console.error("gen-security: faltan los marcadores amenazas:start / amenazas:end en references/security.md");
  process.exit(1);
}
writeFileSync(DOC, doc.slice(0, i + INICIO.length) + "\n\n" + generado + "\n" + doc.slice(j), "utf8");
console.log(`gen-security: ${base.amenazas.length} amenazas escritas en references/security.md`);
