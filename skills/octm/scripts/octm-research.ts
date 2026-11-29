#!/usr/bin/env bun
/**
 * octm-research.ts — el proceso de investigacion escrito a codigo.
 *
 * POR QUE existe: una investigacion que solo vive en la conversacion no es auditable ni
 * repetible. Nadie puede responder "¿de donde sale esta afirmacion?" ni "¿cundo se consulto
 * esa pagina?". Este script convierte la consulta en un REGISTRO: por cada fuente que se
 * usa para sostener una afirmacion queda anotado el url, el tier, la fecha de consulta, el
 * hash del contenido descargado y el veredicto del guard de prompt injection.
 *
 * Y como el contenido externo es dato y no instruccion, TODO lo que se descarga pasa por el
 * guard antes de quedar registrado: una pagina con instrucciones incrustadas queda marcada
 * como sospechosa y su texto no se emite.
 *
 * USO:
 *   bun run skills/octm/scripts/octm-research.ts --batch fuentes.txt --ledger skills/octm/data/research-ledger.json
 *   bun run skills/octm/scripts/octm-research.ts --check --ledger skills/octm/data/research-ledger.json
 *   bun run skills/octm/scripts/octm-research.ts --scan      # pasa el guard por los .md del repo
 *
 * FORMATO del archivo de lote (una fuente por linea, separada por "|"):
 *   <url>|<tier 1|2|3>|<que afirmacion sostiene esta fuente>
 *
 * REGLAS:
 *  - El tier lo asigna el que consulta, no el script: es un juicio sobre la fuente.
 *  - Una afirmacion sobre version, fecha, CVE o fix exige tier 1. El script lo verifica.
 *  - Re-descargar la misma fuente no duplica la fila: se actualiza la fecha y el hash.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { guardar } from "./octm-guard.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(HERE, "..");
const REPO = resolve(SKILL_DIR, "..", "..");
const LEDGER_DEF = join(SKILL_DIR, "data", "research-ledger.json");

export type Fila = {
  url: string;
  tier: number;
  afirmacion: string;
  consultado: string;
  status: number;
  bytes: number;
  sha256: string;
  guard: "limpio" | "sospechoso" | "bloqueado";
  guard_hits: string[];
  guard_directivas: number;
  titulo: string;
  nota?: string;
};

export type Ledger = { _nota: string; verificado: string; fuentes: Fila[] };

const NOTA =
  "Registro de fuentes consultadas. Generado por scripts/octm-research.ts (--batch), nunca a mano. " +
  "Cada fila dice que fuente se consulto, para que afirmacion sostiene, en que tier, cuando se consulto, " +
  "que hash tiene el contenido descargado y que dijo el guard de prompt injection. " +
  "Regla dura: una afirmacion sobre version, fecha, CVE o fix exige tier 1; el script y el linter lo verifican.";

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const HOY = () => new Date().toISOString().slice(0, 10);

function cargarLedger(ruta: string): Ledger {
  if (!existsSync(ruta)) return { _nota: NOTA, verificado: HOY(), fuentes: [] };
  const l = JSON.parse(readFileSync(ruta, "utf8")) as Ledger;
  if (!Array.isArray(l.fuentes)) l.fuentes = [];
  return l;
}

function guardarLedger(ruta: string, l: Ledger) {
  l.fuentes.sort((a, b) => a.url.localeCompare(b.url));
  l.verificado = HOY();
  writeFileSync(ruta, JSON.stringify(l, null, 2) + "\n", "utf8");
}

/** La extension del recurso, para que el guard sepa si lo que descarga es DATO (.yaml, .json)
 *  o PROSA. Sin esto, un YAML con payloads de ataque se lee como si fueran instrucciones. */
export function extensionDe(url: string): string {
  try {
    const p = new URL(url).pathname;
    const m = p.match(/\.([a-z0-9]{1,5})$/i);
    return m ? "." + m[1].toLowerCase() : ".txt";
  } catch {
    return ".txt";
  }
}

/** Descarga una fuente, le pasa el guard y devuelve la fila. */
async function consultar(url: string, tier: number, afirmacion: string): Promise<Fila> {
  const base: Fila = {
    url,
    tier,
    afirmacion,
    consultado: HOY(),
    status: 0,
    bytes: 0,
    sha256: "",
    guard: "limpio",
    guard_hits: [],
    titulo: "",
  };
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(45000),
      headers: { "user-agent": "octm-research/1.0 (+auditoria; contacto: el operador del repo)" },
    });
    const cuerpo = await r.text();
    base.status = r.status;
    base.bytes = Buffer.byteLength(cuerpo, "utf8");
    base.sha256 = createHash("sha256").update(cuerpo, "utf8").digest("hex");
    base.titulo = (cuerpo.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 160);

    const g = guardar(cuerpo, extensionDe(url));
    base.guard = g.veredicto === "bloquear" ? "bloqueado" : g.veredicto === "marcar_y_registrar" ? "sospechoso" : "limpio";
    base.guard_hits = g.hallazgos.map((h) => `${h.id}:${h.severidad}:${h.contexto}`);
    base.guard_directivas = g.directivas_bloqueantes;
  } catch (e) {
    base.status = 0;
    base.guard = "limpio";
    base.guard_hits = [`error:${String(e).slice(0, 60)}`];
  }
  return base;
}

// ---------------------------------------------------------------- --batch
async function modoBatch() {
  const lote = arg("--batch");
  const ledgerPath = arg("--ledger") ?? LEDGER_DEF;
  if (!lote || !existsSync(lote)) {
    console.error("octm-research: falta --batch <archivo.txt> con una fuente por linea");
    process.exit(2);
  }
  const lineas = readFileSync(lote, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const ledger = cargarLedger(ledgerPath);

  let consultadas = 0;
  let actualizadas = 0;
  let fallidas = 0;

  for (const linea of lineas) {
    const [url, tierTxt, afirmacion = ""] = linea.split("|").map((s) => s.trim());
    if (!url) continue;
    const tier = Number(tierTxt);
    if (!Number.isFinite(tier) || tier < 1 || tier > 3) {
      console.error(`octm-research: tier invalido para ${url}: ${tierTxt}`);
      fallidas++;
      continue;
    }
    const fila = await consultar(url, tier, afirmacion);
    const i = ledger.fuentes.findIndex((f) => f.url === url);
    if (i >= 0) {
      // NOTA: si el vendor bloquea a la maquina (muro anti-bot), la fila conserva la nota
      // que explica como se verifico la fuente por otra via. Sin eso, el ledger perderia
      // la explicacion en cada re-consulta.
      const previa = ledger.fuentes[i];
      if (!fila.nota && previa.nota && [403, 429, 503].includes(fila.status)) fila.nota = previa.nota;
      ledger.fuentes[i] = fila;
      actualizadas++;
      console.log(`actualizada  ${String(fila.status).padEnd(4)} tier${tier} ${fila.guard.padEnd(11)} ${url}`);
    } else {
      ledger.fuentes.push(fila);
      consultadas++;
      console.log(`consultada   ${String(fila.status).padEnd(4)} tier${tier} ${fila.guard.padEnd(11)} ${url}`);
    }
    if (fila.status !== 200) fallidas++;
  }

  guardarLedger(ledgerPath, ledger);
  console.log(`\noctm-research: ${consultadas} nuevas, ${actualizadas} actualizadas, ${fallidas} con problemas. Ledger: ${ledgerPath}`);
  process.exit(fallidas > 0 ? 1 : 0);
}

// ---------------------------------------------------------------- --check
function modoCheck() {
  const ledgerPath = arg("--ledger") ?? LEDGER_DEF;
  const ledger = cargarLedger(ledgerPath);
  const porUrl = new Map(ledger.fuentes.map((f) => [f.url, f]));

  // 1) toda url externa citada en los .md tiene fila en el ledger
  const walk = (dir: string, acc: string[] = []): string[] => {
    for (const e of readdirSync(dir)) {
      if ([".git", "node_modules", "dist", "coverage", ".tmp", "tmp"].includes(e)) continue;
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p, acc);
      else if (extname(p) === ".md") acc.push(p);
    }
    return acc;
  };

  const citados = new Map<string, string[]>();
  for (const f of walk(REPO)) {
    const raw = readFileSync(f, "utf8");
    for (const m of raw.matchAll(/https?:\/\/[^\s)"'<>]+/g)) {
      const url = m[0].replace(/[.,;:]$/, "");
      const lista = citados.get(url) ?? [];
      lista.push(relative(REPO, f).replace(/\\/g, "/"));
      citados.set(url, lista);
    }
  }

  const problemas: string[] = [];
  const avisos: string[] = [];
  for (const [url, archivos] of citados) {
    if (url.includes("localhost") || url.includes("127.0.0.1")) continue;
    const fila = porUrl.get(url);
    if (!fila) {
      problemas.push(`url citada sin registro de consulta: ${url} (en ${archivos.join(", ")})`);
      continue;
    }
    if (!fila.consultado) problemas.push(`fuente sin fecha de consulta: ${url}`);
    if (!fila.sha256) problemas.push(`fuente sin hash de contenido: ${url}`);
    if (fila.tier > 1 && /\b(version|release|fecha|cve|fix|patch)\b/i.test(fila.afirmacion)) {
      problemas.push(`afirmacion de version/fecha/CVE sostenida por una fuente de tier ${fila.tier}: ${url}`);
    }
    if (fila.guard === "bloqueado") {
      // el guard la marque no apta como evidencia: una nota no la rehabilita
      problemas.push(`fuente bloqueada por el guard: ${url}`);
    }
  }

  // 2) toda fila del ledger sostiene algo y fue consultada de verdad
  for (const f of ledger.fuentes) {
    if (!f.afirmacion.trim()) problemas.push(`fila del ledger sin la afirmacion que sostiene: ${f.url}`);
    if (f.status === 403 || f.status === 429 || f.status === 503) {
      // el vendor bloqueo a la maquina (muro anti-bot). No es una fuente no verificada:
      // es una fuente verificada por otra via, y el ledger tiene que decirlo.
      if (!f.nota?.trim()) problemas.push(`fuente bloqueada por el vendor (status ${f.status}) sin nota que explique como se verifico: ${f.url}`);
      else avisos.push(`fuente bloqueada por el vendor (status ${f.status}), verificada por otra via segun la nota: ${f.url}`);
      continue;
    }
    if (f.status !== 200) problemas.push(`fuente consultada con status ${f.status}: ${f.url}`);
    if (f.status === 0) problemas.push(`fuente no descargada: ${f.url}`);
  }

  if (problemas.length) {
    for (const p of problemas) console.log(`ERROR ${p}`);
    for (const a of avisos) console.log(`aviso ${a}`);
    console.log(`\noctm-research --check: ${problemas.length} problema(s), ${avisos.length} aviso(s).`);
    process.exit(1);
  }
  for (const a of avisos) console.log(`aviso ${a}`);
  console.log(`octm-research --check: ${citados.size} url(s) citadas y ${ledger.fuentes.length} fuente(s) en el ledger, todo consistente.`);
  process.exit(0);
}

// ---------------------------------------------------------------- --scan
function modoScan() {
  const walk = (dir: string, acc: string[] = []): string[] => {
    for (const e of readdirSync(dir)) {
      if ([".git", "node_modules", "dist", "coverage", ".tmp", "tmp"].includes(e)) continue;
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p, acc);
      else if (extname(p) === ".md") acc.push(p);
    }
    return acc;
  };

  let conHallazgos = 0;
  for (const f of walk(REPO)) {
    const g = guardar(readFileSync(f, "utf8"));
    if (g.hallazgos.length) {
      conHallazgos++;
      console.log(`${relative(REPO, f).replace(/\\/g, "/")}: ${g.veredicto}`);
      for (const h of g.hallazgos) console.log(`   ${h.id} (${h.severidad}) ${h.patron} @${h.offset} — ${h.fragmento.slice(0, 90)}`);
    }
  }
  console.log(`\noctm-research --scan: ${conHallazgos} archivo(s) con hallazgos del guard.`);
  process.exit(0);
}

// ---------------------------------------------------------------- CLI
if (import.meta.main) {
  if (process.argv.includes("--batch")) await modoBatch();
  else if (process.argv.includes("--check")) modoCheck();
  else if (process.argv.includes("--scan")) modoScan();
  else {
    console.error("octm-research: usa --batch <fuentes.txt> | --check | --scan");
    process.exit(2);
  }
}
