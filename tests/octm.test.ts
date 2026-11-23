/**
 * octm.test.ts — la autovalidacion del metodo.
 *
 * ESTAS PRUEBAS EXISTEN POR UNA RAZON: una skill de testing cuya propia suite no esta verificada
 * no es mas que una afirmacion sobre testing. Cada test comprueba un invariante que, si se rompe,
 * hace que el metodo mienta: el catalogo que se publica debe ser el catalogo que existe, cada tool
 * debe estar en un unico rol, cada intencion debe tener un criterio de salida y un punto ciego,
 * y el linter debe pasar limpio sobre el propio repositorio.
 *
 * Se ejecutan con: bun test
 */

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const SKILL_DIR = join(REPO, "skills", "octm");

const readJson = <T,>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const canon = readJson<any>(join(SKILL_DIR, "data", "canonical-tools.json"));
const roles = readJson<any>(join(SKILL_DIR, "data", "roles.json"));
const intents = readJson<any>(join(SKILL_DIR, "data", "intents.json"));
const skillMd = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8");

const walk = (dir: string, acc: string[] = []): string[] => {
  for (const e of require("node:fs").readdirSync(dir) as string[]) {
    if ([".git", "node_modules", "dist", "coverage"].includes(e)) continue;
    const p = join(dir, e);
    if (require("node:fs").statSync(p).isDirectory()) walk(p, acc);
    else if (/\.(md|ts|json|toml|yml|yaml)$/.test(e)) acc.push(p);
  }
  return acc;
};

describe("OCTM — autovalidacion del metodo", () => {
  test("el SKILL.md tiene frontmatter con name y description", () => {
    expect(skillMd.startsWith("---")).toBe(true);
    const fm = skillMd.slice(3, skillMd.indexOf("---", 3));
    expect(fm).toMatch(/^name\s*:\s*\S/m);
    expect(fm).toMatch(/^description\s*:\s*\S/m);
  });

  test("el catalogo publicado en el SKILL.md coincide con los datos", () => {
    const i = skillMd.indexOf("<!-- catalog:start -->");
    const j = skillMd.indexOf("<!-- catalog:end -->");
    expect(i).toBeGreaterThan(-1);
    expect(j).toBeGreaterThan(i);
    const block = skillMd.slice(i, j);
    for (const [server, s] of Object.entries<any>(canon.servidores)) {
      const raw = block.split(`### Servidor \`${server}\``)[1] ?? "";
      const section = raw.split("\n### ")[0];
      const bullets = [...section.matchAll(/^- `([a-z0-9_]+)`/gm)].map((x) => x[1]);
      expect(bullets.length).toBe(s.vivas.length);
      expect([...bullets].sort()).toEqual([...s.vivas].sort());
      // el total declarado en el encabezado es el numero real de la seccion
      const head = section.split("\n")[0];
      expect(head).toContain(`(${s.vivas.length} tools)`);
    }
  });

  test("cada tool viva esta en exactamente un rol y cada tool de un rol existe", () => {
    const known = new Set<string>();
    for (const s of Object.values<any>(canon.servidores)) for (const t of s.vivas) known.add(t);
    const assigned = new Map<string, string[]>();
    for (const r of roles.roles) {
      for (const [server, tools] of Object.entries<any>(r.impl)) {
        if (server === "local") continue;
        for (const t of tools) {
          expect(known.has(t)).toBe(true);
          assigned.set(t, [...(assigned.get(t) ?? []), r.id]);
        }
      }
    }
    for (const t of known) expect(assigned.get(t)?.length ?? 0).toBe(1);
    expect(assigned.size).toBe(known.size);
  });

  test("los totales por servidor cuadran con sus listas", () => {
    for (const [server, s] of Object.entries<any>(canon.servidores)) {
      expect(s.vivas.length + s.deprecadas.length + s.congeladas.length).toBe(s.total);
    }
  });

  test("cada intencion tiene senal, punto ciego, criterio de salida y roles validos", () => {
    const roleIds = new Set(roles.roles.map((r: any) => r.id));
    const ids = new Set<string>();
    for (const it of intents.intenciones) {
      expect(ids.has(it.id)).toBe(false);
      ids.add(it.id);
      expect(it.senal.trim().length).toBeGreaterThan(10);
      expect(it.punto_ciego.trim().length).toBeGreaterThan(10);
      expect(it.criterio_salida.trim().length).toBeGreaterThan(10);
      expect(roleIds.has(it.rol_principal)).toBe(true);
      expect(Array.isArray(it.rols_apoyo)).toBe(true);
      expect(it.rols_apoyo.length).toBeGreaterThan(0);
      for (const r of it.rols_apoyo) expect(roleIds.has(r)).toBe(true);
    }
    expect(ids.size).toBeGreaterThanOrEqual(9);
  });

  test("todo rol lo usa al menos una intencion", () => {
    for (const r of roles.roles) {
      const used = intents.intenciones.some((it: any) => it.rol_principal === r.id || (it.rols_apoyo ?? []).includes(r.id));
      expect(used).toBe(true);
    }
  });

  test("no hay rutas absolutas de la maquina del autor en el repositorio", () => {
    const bad: string[] = [];
    for (const f of walk(REPO)) {
      const raw = readFileSync(f, "utf8");
      for (const m of raw.matchAll(/(?:[A-Za-z]:\\Users\\|\/home\/)([A-Za-z0-9._-]+)/g)) {
        if (!["you", "nicou"].includes(m[1])) bad.push(`${f}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test("no hay secretos en el repositorio", () => {
    const pats = [
      new RegExp("\\bs" + "k-[A-Za-z0-9_-]{20,}"),
      new RegExp("\\br" + "_[A-Za-z0-9]{12,}"),
      /\bAKIA[0-9A-Z]{16}\b/,
      /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    ];
    const hits: string[] = [];
    for (const f of walk(REPO)) {
      const raw = readFileSync(f, "utf8");
      for (const re of pats) if (re.test(raw)) hits.push(`${f}: ${re.source}`);
    }
    expect(hits).toEqual([]);
  });

  test("todos los enlaces markdown del repositorio resuelven en disco", () => {
    const broken: string[] = [];
    for (const f of walk(REPO).filter((p) => p.endsWith(".md"))) {
      const raw = readFileSync(f, "utf8");
      const dir = dirname(f);
      for (const m of raw.matchAll(/\]\(([^)\s]+)\)/g)) {
        const t = m[1];
        if (/^(https?:|mailto:|#)/.test(t)) continue;
        const clean = t.split("#")[0];
        if (!clean) continue;
        if (!existsSync(resolve(dir, clean))) broken.push(`${f} -> ${t}`);
      }
    }
    expect(broken).toEqual([]);
  });

  test("el generador es idempotente y el catalogo esta sincronizado", () => {
    const r = Bun.spawnSync(["bun", "run", join(SKILL_DIR, "scripts", "gen-catalog.ts"), "--check"]);
    expect(r.exitCode).toBe(0);
    expect(r.stderr.toString()).not.toContain("desincronizado");
  });

  test("el linter pasa limpio sobre el propio repositorio (el test del test)", () => {
    const r = Bun.spawnSync(["bun", "run", join(SKILL_DIR, "scripts", "octm-lint.ts")]);
    const out = r.stdout.toString() + r.stderr.toString();
    expect(out).not.toContain("ERROR");
    expect(r.exitCode).toBe(0);
  });

  test("el linter detecta un error cuando se le inyecta uno (el linter no es vacio)", () => {
    const tmp = join(REPO, ".tmp-lint-selftest.md");
    require("node:fs").writeFileSync(tmp, "# x\n\nvease `C:\\Users\\otro\\secreto\\archivo.md`\n", "utf8");
    const r = Bun.spawnSync(["bun", "run", join(SKILL_DIR, "scripts", "octm-lint.ts")]);
    const out = r.stdout.toString() + r.stderr.toString();
    require("node:fs").unlinkSync(tmp);
    expect(out).toContain("ERROR");
    expect(r.exitCode).toBe(1);
  });

  test("las afirmaciones del SOTA llevan fuente", () => {
    const sota = readFileSync(join(SKILL_DIR, "references", "sota.md"), "utf8");
    const urls = sota.match(/https?:\/\/[^\s)]+/g) ?? [];
    expect(urls.length).toBeGreaterThanOrEqual(8);
    // ninguna linea con una afirmacion de fuente puede quedar sin URL
    for (const line of sota.split("\n")) {
      if (/^\|?\s*(Fuente|source)\s*\|/i.test(line) || /- Fuente:/i.test(line)) {
        expect(line).toMatch(/https?:\/\//);
      }
    }
  });

  test("el golden de intenciones coincide con la matriz actual", () => {
    const golden = readJson<any>(join(REPO, "tests", "golden", "intents.golden.json"));
    const actual = intents.intenciones.map((i: any) => `${i.id}:${i.nombre}`);
    expect(actual).toEqual(golden.intenciones);
  });

  test("el golden de roles coincide con el mapa actual", () => {
    const golden = readJson<any>(join(REPO, "tests", "golden", "roles.golden.json"));
    const actual = roles.roles.map((r: any) => r.id).sort();
    expect(actual).toEqual([...golden.roles].sort());
  });

  test("el golden del catalogo coincide con los conteos actuales", () => {
    const golden = readJson<any>(join(REPO, "tests", "golden", "catalog.golden.json"));
    for (const [server, s] of Object.entries<any>(canon.servidores)) {
      expect(golden.servidores[server].vivas).toBe(s.vivas.length);
    }
  });
});
