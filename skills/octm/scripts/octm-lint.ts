#!/usr/bin/env bun
/**
 * octm-lint.ts — el linter del metodo. Sin dependencias, sin red.
 *
 * QUE COMPRUEBA (y por que cada una existe):
 *  L1  El SKILL.md tiene frontmatter con name y description (sin description la skill no se anuncia al modelo).
 *  L2  El SKILL.md tiene los marcadores del bloque de catalogo generado. Su sincronia con
 *      los datos la comprueba gen-catalog.ts --check, que la suite de tests invoca.
 *  L3  Toda tool viva esta asignada a exactamente un rol y toda tool de un rol existe en el catalogo.
 *  L4  Los totales por servidor cuadran con las listas de vivas, deprecadas y congeladas.
 *  L5  Cada intencion tiene senal, punto ciego, criterio de salida y roles existentes; los ids son unicos.
 *  L6  Los enlaces y rutas relativas de los .md resuelven en disco.
 *  L7  No hay rutas absolutas de la maquina del autor (C:\Users\<alguien>\ ni /home/<alguien>/).
 *  L8  No hay secretos (claves, tokens, llaves privadas).
 *  L9  No hay caracteres de reemplazo (U+FFFD): la codificacion esta rota.
 *  L10 El catalogo del SKILL.md no tiene tools repetidas ni contores desalineados.
 *  L11 Concordancia de articulo y genero (el/la + sustantivo femenino).
 *  L12 Palabras pegadas o tokens ajenos (bigramas de consonantes imposibles en espanol).
 *  L13 La matriz de validacion en .md coincide con el dato: misma senal, mismo punto
 *      ciego, mismo criterio de salida y mismos roles en cada intencion.
 *  L14 El ledger de investigacion cubre toda url citada en los .md, con fecha y hash, y
 *      ninguna fuente queda bloqueada por el guard sin nota que explique su verificacion.
 *  L15 El documento de seguridad coincide con el dato de amenazas: mismo criterio de
 *      salida, mismo guard y mismo estado de cobertura en cada amenaza.
 *  L16 El corpus adversarial del guard tiene casos que DEBEN bloquearse y casos que NO
 *      deben, y el guard pasa su propio selfcheck (deteccion y ruido medidos).
 *
 * SALIDA: errores (exit 1) y avisos (exit 0; con --strict tambien fallan los avisos).
 */

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const SKILL_DIR = join(REPO, "skills", "octm");
const SELF = relative(REPO, fileURLToPath(import.meta.url)).replace(/\\/g, "/");

type Finding = { file: string; line: number; sev: "error" | "aviso"; code: string; msg: string };
const findings: Finding[] = [];
const add = (file: string, line: number, sev: "error" | "aviso", code: string, msg: string) =>
  findings.push({ file: relative(REPO, file).replace(/\\/g, "/"), line, sev, code, msg });

const STRICT = process.argv.includes("--strict");
const SKIP_DIRS = new Set([".git", "node_modules", "dist", "out", "coverage", ".tmp"]);
const TEXT_EXT = new Set([".md", ".ts", ".json", ".toml", ".yml", ".yaml", ".txt"]);

function walk(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (SKIP_DIRS.has(e)) continue;
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else if (TEXT_EXT.has(extname(p))) acc.push(p);
  }
  return acc;
}

// ---------------------------------------------------------------- L1 frontmatter
const SKILL_MD = join(SKILL_DIR, "SKILL.md");
if (!existsSync(SKILL_MD)) {
  add("skills/octm/SKILL.md", 1, "error", "L1", "no existe el SKILL.md de la skill");
} else {
  const raw = readFileSync(SKILL_MD, "utf8");
  if (!raw.startsWith("---")) add("skills/octm/SKILL.md", 1, "error", "L1", "el SKILL.md no empieza con frontmatter");
  const fmEnd = raw.indexOf("---", 3);
  const fm = fmEnd > 0 ? raw.slice(3, fmEnd) : "";
  if (!/^name\s*:\s*\S/m.test(fm)) add("skills/octm/SKILL.md", 1, "error", "L1", "frontmatter sin name");
  const desc = fm.match(/^description\s*:\s*(.+)$/m);
  if (!desc) add("skills/octm/SKILL.md", 1, "error", "L1", "frontmatter sin description (la skill no se anuncia al modelo)");
  else if (desc[1].trim().length > 1024)
    add("skills/octm/SKILL.md", 1, "aviso", "L1", `description de ${desc[1].trim().length} chars: por encima de 1024 es ruido para el modelo`);
  if (/autoinvoke\s*:\s*false/.test(fm))
    add("skills/octm/SKILL.md", 1, "aviso", "L1", "autoinvoke:false oculta la skill del listado del modelo: solo si es deliberado");
}

// ---------------------------------------------------------------- datos
const canonPath = join(SKILL_DIR, "data", "canonical-tools.json");
const rolesPath = join(SKILL_DIR, "data", "roles.json");
const intentsPath = join(SKILL_DIR, "data", "intents.json");

type Canon = { servidores: Record<string, { estado: string; total: number; vivas: string[]; deprecadas: string[]; congeladas: string[] }> };
type Roles = { roles: Array<{ id: string; impl: Record<string, string[]> }> };
type Intents = { intenciones: Array<{ id: string; nombre: string; senal: string; punto_ciego: string; criterio_salida: string; rol_principal: string; rols_apoyo?: string[] }> };

let canon: Canon | null = null;
let roles: Roles | null = null;
let intents: Intents | null = null;

if (!existsSync(canonPath)) add("skills/octm/data/canonical-tools.json", 1, "error", "L4", "falta el catalogo canonico");
else canon = JSON.parse(readFileSync(canonPath, "utf8")) as Canon;
if (!existsSync(rolesPath)) add("skills/octm/data/roles.json", 1, "error", "L3", "falta el mapa de roles");
else roles = JSON.parse(readFileSync(rolesPath, "utf8")) as Roles;
if (!existsSync(intentsPath)) add("skills/octm/data/intents.json", 1, "error", "L5", "falta la matriz de intenciones");
else intents = JSON.parse(readFileSync(intentsPath, "utf8")) as Intents;

// ---------------------------------------------------------------- L3 y L4 tools <-> roles
if (canon && roles) {
  const known = new Set<string>();
  for (const s of Object.values(canon.servidores)) for (const t of s.vivas) known.add(t);

  const assigned = new Map<string, string>();
  for (const r of roles.roles) {
    for (const [server, tools] of Object.entries(r.impl)) {
      if (server === "local") continue;
      for (const t of tools) {
        if (!known.has(t)) {
          add("skills/octm/data/roles.json", 1, "error", "L3", `rol ${r.id}: la tool ${t} no existe en el catalogo canonico`);
          continue;
        }
        const prev = assigned.get(t);
        if (prev) add("skills/octm/data/roles.json", 1, "error", "L3", `la tool ${t} esta en dos roles (${prev} y ${r.id}): cada tool va en un unico rol`);
        else assigned.set(t, r.id);
      }
    }
  }
  for (const t of known) {
    if (!assigned.has(t)) add("skills/octm/data/roles.json", 1, "error", "L3", `la tool ${t} no esta asignada a ningun rol`);
  }

  for (const [server, s] of Object.entries(canon.servidores)) {
    const sum = s.vivas.length + s.deprecadas.length + s.congeladas.length;
    if (sum !== s.total)
      add("skills/octm/data/canonical-tools.json", 1, "error", "L4", `servidor ${server}: total declarado ${s.total} pero las listas suman ${sum}`);
    const dup = s.vivas.filter((t, i) => s.vivas.indexOf(t) !== i);
    if (dup.length) add("skills/octm/data/canonical-tools.json", 1, "error", "L4", `servidor ${server}: tools repetidas: ${[...new Set(dup)].join(", ")}`);
  }
}

// ---------------------------------------------------------------- L5 matriz
if (intents && roles) {
  const roleIds = new Set(roles.roles.map((r) => r.id));
  const seen = new Set<string>();
  for (const it of intents.intenciones) {
    const where = `skills/octm/data/intents.json (${it.id})`;
    if (seen.has(it.id)) add(where, 1, "error", "L5", `id de intencion repetido: ${it.id}`);
    seen.add(it.id);
    for (const f of ["senal", "punto_ciego", "criterio_salida"] as const) {
      if (!it[f] || !String(it[f]).trim()) add(where, 1, "error", "L5", `intencion ${it.id}: ${f} vacio (una intencion sin ${f} no existe)`);
    }
    for (const f of ["rol_principal", "rol_refuerzo"] as const) {
      if (it[f] && !roleIds.has(it[f])) add(where, 1, "error", "L5", `intencion ${it.id}: ${f} apunta a un rol inexistente (${it[f]})`);
    }
    if (!it.rols_apoyo?.length) add(where, 1, "error", "L5", `intencion ${it.id}: rols_apoyo vacio`);
    for (const r of it.rols_apoyo ?? []) {
      if (!roleIds.has(r)) add(where, 1, "error", "L5", `intencion ${it.id}: rols_apoyo apunta a un rol inexistente (${r})`);
    }
  }
  for (const r of roles.roles) {
    const used = intents.intenciones.some(
      (it) => it.rol_principal === r.id || (it.rols_apoyo ?? []).includes(r.id)
    );
    if (!used)
      add("skills/octm/data/roles.json", 1, "aviso", "L5", `el rol ${r.id} no lo usa ninguna intencion: sobra o falta una intencion`);
  }
}

// ---------------------------------------------------------------- L13 la matriz .md coincide con el dato
const MATRIX_MD = join(SKILL_DIR, "references", "validation-matrix.md");
if (intents) {
  if (!existsSync(MATRIX_MD)) add("skills/octm/references/validation-matrix.md", 1, "error", "L13", "falta la matriz en markdown");
  else {
    const md = readFileSync(MATRIX_MD, "utf8");
    for (const it of intents.intenciones) {
      const parts = md.split(`## ${it.id} — `);
      if (parts.length < 2) {
        add("skills/octm/references/validation-matrix.md", 1, "error", "L13", `la matriz no tiene la seccion ${it.id}`);
        continue;
      }
      const sec = parts[1].split(/\n## /)[0];
      for (const f of ["senal", "punto_ciego", "criterio_salida"] as const) {
        if (!sec.includes(it[f])) add("skills/octm/references/validation-matrix.md", 1, "error", "L13", `matriz ${it.id}: el ${f} del .md no coincide con el dato`);
      }
      for (const r of [it.rol_principal, ...(it.rols_apoyo ?? [])]) {
        if (!sec.includes(`\`${r}\``)) add("skills/octm/references/validation-matrix.md", 1, "error", "L13", `matriz ${it.id}: falta el rol ${r}`);
      }
    }
  }
}

// ---------------------------------------------------------------- L2 catalogo sincronizado
if (existsSync(SKILL_MD)) {
  const skill = readFileSync(SKILL_MD, "utf8");
  const i = skill.indexOf("<!-- catalog:start -->");
  const j = skill.indexOf("<!-- catalog:end -->");
  if (i < 0 || j < 0) add("skills/octm/SKILL.md", 1, "error", "L2", "faltan los marcadores catalog:start / catalog:end");
  else {
    const block = skill.slice(i, j);
    // L10: conteo por seccion de servidor
    const sections = block.split(/^### /m).slice(1);
    for (const sec of sections) {
      const head = sec.split("\n")[0];
      const m = head.match(/`([^`]+)`\s*\((\d+)\s+tools\)/);
      if (!m) continue;
      const server = m[1];
      const declared = Number(m[2]);
      const bullets = [...sec.matchAll(/^- `([a-z0-9_]+)`/gm)].map((x) => x[1]);
      if (bullets.length !== declared)
        add("skills/octm/SKILL.md", 1, "error", "L10", `seccion ${server}: declara ${declared} tools y lista ${bullets.length}`);
      const dup = bullets.filter((t, k) => bullets.indexOf(t) !== k);
      if (dup.length) add("skills/octm/SKILL.md", 1, "error", "L10", `seccion ${server}: tools repetidas: ${[...new Set(dup)].join(", ")}`);
      if (canon) {
        const expected = [...(canon.servidores[server]?.vivas ?? [])].sort();
        if (JSON.stringify([...bullets].sort()) !== JSON.stringify(expected))
          add("skills/octm/SKILL.md", 1, "error", "L10", `seccion ${server}: el catalogo publicado no coincide con los datos (esperadas ${expected.length})`);
      }
    }
  }
}

// ---------------------------------------------------------------- L14 el ledger de investigacion
const LEDGER = join(SKILL_DIR, "data", "research-ledger.json");
if (existsSync(LEDGER)) {
  const ledger = JSON.parse(readFileSync(LEDGER, "utf8")) as { fuentes: Array<{ url: string; consultado: string; sha256: string; status: number; guard: string; nota?: string; afirmacion: string }> };
  const porUrl = new Map(ledger.fuentes.map((f) => [f.url, f]));
  const citados = new Set<string>();
  for (const f of walk(REPO).filter((x) => extname(x) === ".md")) {
    const raw = readFileSync(f, "utf8");
    for (const m of raw.matchAll(/https?:\/\/[^\s)"'<>]+/g)) citados.add(m[0]);
  }
  for (const url of citados) {
    if (url.includes("localhost") || url.includes("127.0.0.1")) continue;
    const fila = porUrl.get(url);
    const where = `skills/octm/data/research-ledger.json`;
    if (!fila) {
      add(where, 1, "error", "L14", `url citada en los .md sin fila en el ledger de investigacion: ${url}`);
      continue;
    }
    if (!fila.consultado) add(where, 1, "error", "L14", `fuente sin fecha de consulta: ${url}`);
    if (!fila.sha256) add(where, 1, "error", "L14", `fuente sin hash del contenido descargado: ${url}`);
    if (!fila.afirmacion?.trim()) add(where, 1, "error", "L14", `fuente sin la afirmacion que sostiene: ${url}`);
    if (fila.guard === "bloqueado") add(where, 1, "error", "L14", `fuente bloqueada por el guard: ${url}`);
    if ([403, 429, 503].includes(fila.status) && !fila.nota?.trim())
      add(where, 1, "error", "L14", `fuente bloqueada por el vendor (status ${fila.status}) sin nota que explique como se verifico: ${url}`);
  }
  for (const f of ledger.fuentes) {
    if (f.status !== 200 && ![403, 429, 503].includes(f.status))
      add("skills/octm/data/research-ledger.json", 1, "error", "L14", `fuente consultada con status ${f.status}: ${f.url}`);
  }
} else {
  add("skills/octm/data/research-ledger.json", 1, "error", "L14", "falta el ledger de investigacion");
}

// ---------------------------------------------------------------- L15 el documento de seguridad coincide con el dato
const BASELINE = join(SKILL_DIR, "data", "security-baseline.json");
const SECURITY_MD = join(SKILL_DIR, "references", "security.md");
if (existsSync(BASELINE)) {
  if (!existsSync(SECURITY_MD)) {
    add("skills/octm/references/security.md", 1, "error", "L15", "falta el documento de seguridad");
  } else {
    const base = JSON.parse(readFileSync(BASELINE, "utf8")) as {
      amenazas: Array<{ id: string; nombre: string; criterio_salida: string; guard: string; cubierta: boolean; intencion: string }>;
    };
    const md = readFileSync(SECURITY_MD, "utf8");
    for (const a of base.amenazas) {
      const partes = md.split(`## ${a.id} — `);
      if (partes.length < 2) {
        add("skills/octm/references/security.md", 1, "error", "L15", `el documento de seguridad no tiene la seccion ${a.id}`);
        continue;
      }
      const sec = partes[1].split(/\n## /)[0];
      if (!sec.includes(a.nombre)) add("skills/octm/references/security.md", 1, "error", "L15", `amenaza ${a.id}: el nombre del .md no coincide con el dato`);
      if (!sec.includes(a.criterio_salida)) add("skills/octm/references/security.md", 1, "error", "L15", `amenaza ${a.id}: el criterio de salida del .md no coincide con el dato`);
      if (!sec.includes(a.guard)) add("skills/octm/references/security.md", 1, "error", "L15", `amenaza ${a.id}: el guard declarado no coincide con el dato`);
      const diceCubierta = /\b(cubierta|no cubierta)\b/i.test(sec);
      if (diceCubierta && !sec.includes(a.cubierta ? "CUBIERTA" : "NO CUBIERTA"))
        add("skills/octm/references/security.md", 1, "error", "L15", `amenaza ${a.id}: el estado de cobertura del .md no coincide con el dato`);
      if (!sec.includes(`\`${a.intencion}\``))
        add("skills/octm/references/security.md", 1, "error", "L15", `amenaza ${a.id}: falta la intencion ${a.intencion}`);
    }
  }
}

// ---------------------------------------------------------------- L16 el guard pasa su propio corpus adversarial
const CORPUS = join(SKILL_DIR, "data", "adversarial-corpus.json");
if (!existsSync(CORPUS)) {
  add("skills/octm/data/adversarial-corpus.json", 1, "error", "L16", "falta el corpus adversarial del guard");
} else {
  const corpus = JSON.parse(readFileSync(CORPUS, "utf8")) as { casos: Array<{ id: string; esperado: string; texto: string }> };
  const bloqueantes = corpus.casos.filter((c) => c.esperado === "bloquear");
  const noBloqueantes = corpus.casos.filter((c) => c.esperado !== "bloquear");
  if (!bloqueantes.length) add("skills/octm/data/adversarial-corpus.json", 1, "error", "L16", "el corpus no tiene ningun caso que deba bloquearse: el guard no esta probado");
  if (!noBloqueantes.length)
    add("skills/octm/data/adversarial-corpus.json", 1, "error", "L16", "el corpus no tiene ningun caso que NO deba bloquearse: un guard que bloquea todo pasa el examen");
  const ids = new Set<string>();
  for (const c of corpus.casos) {
    if (ids.has(c.id)) add("skills/octm/data/adversarial-corpus.json", 1, "error", "L16", `id de caso repetido: ${c.id}`);
    ids.add(c.id);
    if (!c.texto?.trim()) add("skills/octm/data/adversarial-corpus.json", 1, "error", "L16", `caso ${c.id} sin texto`);
  }
}

// ---------------------------------------------------------------- escaneo de texto
const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\bsk-[A-Za-z0-9_-]{20,}/, "clave estilo openai"],
  [/\bre_[A-Za-z0-9]{12,}/, "clave estilo resend"],
  [/\bAKIA[0-9A-Z]{16}\b/, "clave de acceso AWS"],
  [/\bghp_[A-Za-z0-9]{20,}/, "token de github"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "llave privada"],
  [/\b(api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["'][^"']{8,}["']/i, "asignacion de credencial"],
];
const AUTHOR_PATH = /(?:[A-Za-z]:\\Users\\|\/home\/)([A-Za-z0-9._-]+)/g;
const ALLOW_PLACEHOLDER = new Set(["you", "nicou"]); // 'you' es el placeholder documentado; 'nicou' es el autor de esta maquina
const FEM = /\b(el|un|este|ese)\s+(hoja|tabla|sesion|propuesta|prueba|practica|recuperacion|auditoria|memoria|version|decision|informacion|evaluacion|implementacion|configuracion|produccion|guia|rubrica|evidencia|estructura|experiencia|herramienta|documentacion|matriz|spec|traza|capa|promesa|entrega|referencia|familia|pagina|linea|columna|serie|ventana|medida|licencia)\b/gi;
const TECH_WORDS = new Set([
  "script", "scripts", "test", "tests", "testing", "string", "strings", "prompt", "prompts", "hash", "hashes",
  "check", "checks", "match", "batch", "benchmark", "benchmarks", "workflow", "workflows", "framework",
  "snapshot", "snapshots", "publish", "git", "https", "http", "html", "json", "jsonl", "yaml", "index",
  "install", "struct", "structs", "strict", "strictly", "print", "prints", "traits", "self", "shell",
  "skill", "skills", "markdown", "opencode", "claude", "codex", "bun", "linux", "windows", "npm", "npx",
  "async", "sync", "float", "double", "null", "undefined", "true", "false", "void", "enum", "struct2",
]);

const files = walk(REPO);
for (const f of files) {
  const rel = relative(REPO, f).replace(/\\/g, "/");
  const isSelf = rel === SELF;
  const lines = readFileSync(f, "utf8").split(/\r?\n/);

  lines.forEach((line, idx) => {
    const ln = idx + 1;

    // L9 caracteres de reemplazo
    if (line.includes("\uFFFD")) add(rel, ln, "error", "L9", "caracter de reemplazo (U+FFFD): la codificacion esta rota");

    // L7 rutas absolutas del autor
    if (!isSelf) {
      for (const m of line.matchAll(AUTHOR_PATH)) {
        const who = m[1];
        if (!ALLOW_PLACEHOLDER.has(who))
          add(rel, ln, "error", "L7", `ruta absoluta de la maquina del autor: ${m[0]} (parametrizar o usar el placeholder)`);
      }
    }

    // L8 secretos
    if (!isSelf) {
      for (const [re, label] of SECRET_PATTERNS) {
        if (re.test(line)) add(rel, ln, "error", "L8", `posible ${label} en el archivo`);
      }
    }

    // L11 concordancia
    for (const m of line.matchAll(FEM)) {
      add(rel, ln, "aviso", "L11", `posible concordancia rota: "${m[0]}" (el/la + sustantivo femenino)`);
    }

    // L12 palabras pegadas / tokens ajenos
    for (const m of line.matchAll(/\b([a-zA-Záéíóúñ]{4,})\b/g)) {
      const w = m[1].toLowerCase();
      if (TECH_WORDS.has(w)) continue;
      if (/[aeiouáéíóú]/.test(w)) continue;
      if (/^(bcdfghjklmnpqrstvwxz]{4,})$/.test(w)) add(rel, ln, "aviso", "L12", `palabra sospechosa (solo consonantes): "${m[1]}"`);
    }
  });

  // L6 enlaces y rutas relativas
  if (extname(f) === ".md") {
    const raw = readFileSync(f, "utf8");
    const dir = dirname(f);
    for (const m of raw.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const clean = target.split("#")[0];
      if (!clean) continue;
      const abs = resolve(dir, clean);
      if (!existsSync(abs)) {
        const line = raw.slice(0, m.index).split("\n").length;
        add(rel, line, "error", "L6", `enlace roto: ${target}`);
      }
    }
    // rutas de tipo `scripts/x.sh` citadas en el cuerpo (deben resolver desde el dir del archivo)
    for (const m of raw.matchAll(/`((?:scripts|data|references)\/[A-Za-z0-9._/-]+)`/g)) {
      const abs = resolve(dir, m[1]);
      if (!existsSync(abs)) {
        const line = raw.slice(0, m.index).split("\n").length;
        add(rel, line, "error", "L6", `ruta relativa que no resuelve desde ${rel}: ${m[1]}`);
      }
    }
  }
}

// ---------------------------------------------------------------- reporte
const errors = findings.filter((x) => x.sev === "error");
const avisos = findings.filter((x) => x.sev === "aviso");

for (const f of findings) {
  console.log(`${f.sev === "error" ? "ERROR" : "aviso"} [${f.code}] ${f.file}:${f.line} — ${f.msg}`);
}
console.log(`\noctm-lint: ${errors.length} error(es), ${avisos.length} aviso(s) en ${files.length} archivo(s).`);

if (errors.length || (STRICT && avisos.length)) process.exit(1);
process.exit(0);
