/**
 * octm-lint-datos.ts — las reglas de estructura y de datos del linter.
 *
 * QUE COMPRUEBA: L1 (frontmatter de la skill), la carga de los tres datos (catalogo de
 * tools, roles e intenciones), L3 y L4 (cada tool viva esta en un unico rol y los
 * totales por servidor cuadran), L5 (cada intencion tiene senal, punto ciego, criterio
 * de salida y un rol principal que exista) y L2 (el bloque de catalogo del SKILL.md
 * esta sincronizado con el dato).
 *
 * POR QUE carga el dato: es el unico modulo que lee los tres JSON, y los deja en el
 * estado del contexto para que los otros dos los puedan leer.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { add, estado, files, findings, HERE, REPO, SELF, SKILL_DIR, STRICT, walk } from "./octm-lint-contexto.ts";

export function revisarDatos(): void {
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
  
  
  
  if (!existsSync(canonPath)) add("skills/octm/data/canonical-tools.json", 1, "error", "L4", "falta el catalogo canonico");
  else estado.canon = JSON.parse(readFileSync(canonPath, "utf8")) as Canon;
  if (!existsSync(rolesPath)) add("skills/octm/data/roles.json", 1, "error", "L3", "falta el mapa de roles");
  else estado.roles = JSON.parse(readFileSync(rolesPath, "utf8")) as Roles;
  if (!existsSync(intentsPath)) add("skills/octm/data/intents.json", 1, "error", "L5", "falta la matriz de intenciones");
  else estado.intents = JSON.parse(readFileSync(intentsPath, "utf8")) as Intents;
  
  
    // El dato compartido, ya cargado: estas variables son las que usa el resto del
    // bloque. El objeto estado es el que comparten los modulos.
    const canon = estado.canon;
    const roles = estado.roles;
    const intents = estado.intents;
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
      // El rol principal TIENE que existir y apuntar a un rol real. Antes solo se
      // comprobaba el valor SI estaba presente, asi que una intencion sin rol principal
      // pasaba: la comprobacion de un campo opcional no puede reemplazar a la de un
      // campo obligatorio. Y el campo que se valida tiene que existir en el dato:
      // "rol_refuerzo" no es un campo de la intencion (los campos son rol_principal y
      // rols_apoyo), y validar un campo fantasma no comprueba nada.
      if (!it.rol_principal || !String(it.rol_principal).trim())
        add(where, 1, "error", "L5", `intencion ${it.id}: rol_principal vacio (una intencion sin rol principal no se puede asignar)`);
      else if (!roleIds.has(it.rol_principal))
        add(where, 1, "error", "L5", `intencion ${it.id}: rol_principal apunta a un rol inexistente (${it.rol_principal})`);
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
  
  // ---------------------------------------------------------------- L2 catalogo sincronizado
  if (existsSync(SKILL_MD)) {
    const skill = readFileSync(SKILL_MD, "utf8");
    const i = skill.indexOf("<!-- catalog:start -->");
    const j = skill.indexOf("<!-- catalog:end -->");
    if (i < 0 || j < 0) add("skills/octm/SKILL.md", 1, "error", "L2", "faltan los marcadores catalog:start / catalog:end");
    else {
      const block = skill.slice(i, j);
      // L10: conteo por seccion de servidor.
      // POR QUE se recorren los SERVIDORES DEL DATO y no las secciones publicadas: si se
      // recorrieran las secciones, un servidor que esta en el dato pero no aparece en el
      // catalogo publicado pasaria inadvertido, que es justo el caso que la regla
      // existe para cazar. El recorrido va del dato hacia el documento.
      const publicadas = new Map<string, { declared: number; bullets: string[] }>();
      for (const sec of block.split(/^### /m).slice(1)) {
        const head = sec.split("\n")[0];
        const m = head.match(/`([^`]+)`\s*\((\d+)\s+tools\)/);
        if (!m) continue;
        const bullets = [...sec.matchAll(/^- `([a-z0-9_]+)`/gm)].map((x) => x[1]);
        publicadas.set(m[1], { declared: Number(m[2]), bullets });
      }
      for (const [server, s] of Object.entries(canon?.servidores ?? {})) {
        const pub = publicadas.get(server);
        if (!pub) {
          add("skills/octm/SKILL.md", 1, "error", "L10", `el servidor ${server} esta en los datos y no tiene seccion en el catalogo publicado`);
          continue;
        }
        if (pub.bullets.length !== pub.declared)
          add("skills/octm/SKILL.md", 1, "error", "L10", `seccion ${server}: declara ${pub.declared} tools y lista ${pub.bullets.length}`);
        const dup = pub.bullets.filter((t, k) => pub.bullets.indexOf(t) !== k);
        if (dup.length) add("skills/octm/SKILL.md", 1, "error", "L10", `seccion ${server}: tools repetidas: ${[...new Set(dup)].join(", ")}`);
        const expected = [...s.vivas].sort();
        if (JSON.stringify([...pub.bullets].sort()) !== JSON.stringify(expected))
          add("skills/octm/SKILL.md", 1, "error", "L10", `seccion ${server}: el catalogo publicado no coincide con los datos (esperadas ${expected.length})`);
      }
      // y al reves: una seccion publicada que no esta en el dato tambien es un error
      for (const server of publicadas.keys())
        if (!canon?.servidores[server])
          add("skills/octm/SKILL.md", 1, "error", "L10", `el catalogo publica el servidor ${server} y los datos no lo tienen`);
    }
  }
  
  
}
