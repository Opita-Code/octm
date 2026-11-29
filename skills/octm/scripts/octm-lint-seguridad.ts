/**
 * octm-lint-seguridad.ts — las reglas de la capa de seguridad del linter.
 *
 * QUE COMPRUEBA: L13 (la matriz en .md coincide con el dato, con los campos extraidos y
 * comparados enteros), L14 (el ledger cubre toda url citada, con fecha, hash y la
 * afirmacion que sostiene; bloqueada por el guard es error, bloqueada por el muro del
 * vendor exige nota), L15 (el documento de seguridad coincide con el dato de amenazas:
 * nombre, criterio de salida, guard y cobertura, extraidos y comparados enteros) y L16
 * (el corpus adversarial tiene casos que DEBEN bloquearse y casos que NO deben, con
 * veredicto esperado valido; y el linter EJECUTA el selfcheck del guard).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { add, estado, files, findings, HERE, REPO, SELF, SKILL_DIR, STRICT, walk } from "./octm-lint-contexto.ts";

export function revisarSeguridad(): void {
  // el dato, ya cargado por el modulo de datos
  const canon = estado.canon;
  const intents = estado.intents;
  // ---------------------------------------------------------------- L13 la matriz .md coincide con el dato
  const MATRIX_MD = join(SKILL_DIR, "references", "validation-matrix.md");
  
  /** Extrae el VALOR de un campo de una seccion markdown. POR QUE extraer y no comparar con
   *  includes: una subcadena acepta contenido que no coincide con el dato (un campo
   *  truncado). El valor se compara entero. */
  const campoDe = (seccion: string, etiqueta: string): string => {
    const re = new RegExp(`^\\s*-?\\s*\\*\\*${etiqueta}:\\*\\*\\s*(.*)$`, "m");
    return (seccion.match(re)?.[1] ?? "").trim();
  };
  
  if (intents) {
    if (!existsSync(MATRIX_MD)) add("skills/octm/references/validation-matrix.md", 1, "error", "L13", "falta la matriz en markdown");
    else {
      const md = readFileSync(MATRIX_MD, "utf8");
      for (const it of intents.intenciones) {
        const partes = md.split(`## ${it.id} — `);
        if (partes.length < 2) {
          add("skills/octm/references/validation-matrix.md", 1, "error", "L13", `la matriz no tiene la seccion ${it.id}`);
          continue;
        }
        const sec = partes[1].split(/\n## /)[0];
        for (const [etiqueta, campo] of [
          ["Senal", "senal"],
          ["Punto ciego", "punto_ciego"],
          ["Criterio de salida", "criterio_salida"],
        ] as [string, keyof typeof it][]) {
          const valor = campoDe(sec, etiqueta);
          if (!valor) {
            add("skills/octm/references/validation-matrix.md", 1, "error", "L13", `matriz ${it.id}: falta el campo ${etiqueta}`);
            continue;
          }
          if (valor !== String(it[campo]))
            add("skills/octm/references/validation-matrix.md", 1, "error", "L13", `matriz ${it.id}: el ${campo} del .md no coincide con el dato`);
        }
        const rolTexto = campoDe(sec, "Rol");
        for (const r of [it.rol_principal, ...(it.rols_apoyo ?? [])]) {
          if (!rolTexto.includes(`\`${r}\``)) add("skills/octm/references/validation-matrix.md", 1, "error", "L13", `matriz ${it.id}: falta el rol ${r}`);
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
      // Una fuente bloqueada por el GUARD es siempre un ERROR: el guard la considero no
      // apta como evidencia y una nota no la rehabilita (una nota explica como se
      // verifico, no que sea usable).
      if (fila.guard === "bloqueado")
        add(where, 1, "error", "L14", `fuente bloqueada por el guard: ${url}`);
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
  
        // el nombre del encabezado, exacto
        const encabezado = (sec.split("\n")[0] ?? "").trim();
        if (encabezado !== a.nombre)
          add("skills/octm/references/security.md", 1, "error", "L15", `amenaza ${a.id}: el nombre del .md no coincide con el dato`);
  
        // los campos, extraidos y comparados enteros (no por subcadena)
        const esperado = a.cubierta ? "CUBIERTA" : "NO CUBIERTA";
        for (const [etiqueta, valorDato] of [
          ["Criterio de salida", a.criterio_salida],
          ["Guard", a.guard],
          ["Cobertura", esperado],
        ] as [string, string][]) {
          const valor = campoDe(sec, etiqueta);
          if (!valor) {
            add("skills/octm/references/security.md", 1, "error", "L15", `amenaza ${a.id}: falta el campo ${etiqueta}`);
            continue;
          }
          if (valor !== valorDato)
            add("skills/octm/references/security.md", 1, "error", "L15", `amenaza ${a.id}: el ${etiqueta} del .md no coincide con el dato`);
        }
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
    const corpus = JSON.parse(readFileSync(CORPUS, "utf8")) as { casos: Array<{ id: string; esperado: string; texto: string; porque: string }> };
    const ESPERADOS = ["bloquear", "marcar_y_registrar", "pasar"];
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
      if (!ESPERADOS.includes(c.esperado))
        add("skills/octm/data/adversarial-corpus.json", 1, "error", "L16", `caso ${c.id}: veredicto esperado invalido "${c.esperado}" (validos: ${ESPERADOS.join(", ")})`);
      if (!c.porque?.trim()) add("skills/octm/data/adversarial-corpus.json", 1, "error", "L16", `caso ${c.id} sin el porque de su veredicto esperado`);
    }
  
    // L16 EJECUTA el selfcheck del guard: la cabecera promete que el guard pasa su propio
    // corpus, asi que el linter lo corre en vez de suponerlo.
    const r = Bun.spawnSync(["bun", "run", join(SKILL_DIR, "scripts", "octm-guard.ts"), "--selfcheck"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const salida = r.stdout.toString() + r.stderr.toString();
    if (r.exitCode !== 0)
      add("skills/octm/scripts/octm-guard.ts", 1, "error", "L16", `el guard no pasa su propio corpus adversarial:\n${salida.trim().split("\n").slice(0, 6).join("\n")}`);
  }
  
  
}
