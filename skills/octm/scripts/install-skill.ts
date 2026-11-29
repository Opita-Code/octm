#!/usr/bin/env bun
/**
 * install-skill.ts — instala la skill OCTM en el directorio global de skills de opencode.
 *
 * QUE HACE: crea un enlace (junction en Windows, symlink en POSIX) entre el directorio
 * de la skill en este repositorio y el destino global, de modo que el harness la
 * anuncie y el agente la pueda cargar por su ID.
 *
 * POR QUE UN ENLACE Y NO UNA COPIA: la skill es el metodo, y el metodo evoluciona. Una
 * copia congelada es la peor version posible de una skill: el agente aplicaria reglas
 * viejas creyendo que son las buenas, y nadie se enteraria hasta que algo se rompa. Con
 * un enlace, lo que el agente carga es exactamente lo que hay en el repositorio. Por eso
 * no hay opcion de copia: no es una funcionalidad que falte, es una que no debe existir.
 *
 * NUNCA SE BORRA NADA: lo que hubiera en el destino se aparta con un backup con fecha.
 * El unico borrado es el del enlace, y solo cuando apunta a este repositorio. Medido en
 * Bun sobre Windows: borrar un junction borra el enlace, no lo que hay detras.
 *
 * POR QUE NO SE PISA NADA: si el destino existe y no es un enlace a este repositorio,
 * el script se niega. El trabajo de otro no se tira por el suelo para dejar sitio.
 *
 * EL ID: sale del path, no del frontmatter. Un directorio con SKILL.md es una skill, y
 * el ID es el path relativo a la fuente: `skills/octm/SKILL.md` -> `octm`. Por eso el
 * directorio del destino se llama `octm` y no `OCTM`.
 *
 * USO:
 *   bun run skills/octm/scripts/install-skill.ts              # instala (enlace)
 *   bun run skills/octm/scripts/install-skill.ts --check      # solo comprueba el estado
 *   bun run skills/octm/scripts/install-skill.ts --uninstall  # quita la instalacion
 *   bun run skills/octm/scripts/install-skill.ts --target <dir> # otro destino
 *   bun run skills/octm/scripts/install-skill.ts --force      # rehace el enlace
 */

import { existsSync, lstatSync, mkdirSync, realpathSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
/** El directorio de la skill: el padre de scripts/. Es la fuente de verdad. */
const ORIGEN = resolve(HERE, "..");
/** El ID de la skill: el nombre del directorio de origen, en kebab-case. */
const ID = basename(ORIGEN);

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(n);
const valor = (n: string) => {
  const i = argv.indexOf(n);
  return i !== -1 ? argv[i + 1] : undefined;
};

const CHECK = flag("--check");
const FORCE = flag("--force");
const UNINSTALL = flag("--uninstall");
const DESTINO = resolve(valor("--target") ?? join(homedir(), ".config", "opencode", "skills", ID));

const raizSkills = dirname(DESTINO);
/**
 * DONDE VAN LOS BACKUPS: un directorio hermano del de skills, nunca dentro.
 *
 * POR QUE FUERA: el harness recorre el directorio de skills y treats cada subdirectorio
 * con un SKILL.md como una skill. Un backup dentro se indexa como una skill mas, con un
 * ID que no es valido, y duplica el announcement de la misma skill. Medido: asi fue
 * exactamente como el harness anuncio `octm.bak-2026-11-29` y dejo de anunciar `octm`.
 * El backup va a `<padre>/skills.bak/`, que el harness no recorre.
 */
const DIR_BACKUPS = join(dirname(raizSkills), "skills.bak");

/** ¿Es un enlace (junction en Windows, symlink en POSIX)? */
function esEnlace(p: string): boolean {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

/** ¿El destino ya resuelve al mismo contenido que el origen? */
function mismoContenido(p: string): boolean {
  try {
    return realpathSync(p) === realpathSync(ORIGEN);
  } catch {
    return false;
  }
}

/** La ruta real a la que apunta el enlace, para poder decirla. */
function destinoReal(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

/**
 * Aparta lo que hay en el destino: lo renombra con un backup con fecha, FUERA del
 * directorio de skills.
 *
 * POR QUE renombrar y no borrar: este script no tiene ninguna operacion irreversible.
 * Si alguien lo ejecuta con --force sobre un directorio que no es suyo, lo que pasa es
 * que lo encuentra aparte con fecha, no que desaparece.
 *
 * POR QUE FUERA del directorio de skills: el harness recorre ese directorio y trata
 * cada subdirectorio con un SKILL.md como una skill. Un backup dentro se indexa como
 * una skill mas y duplica el anuncio de la misma. Medido: el harness asi anuncio
 * `octm.bak-2026-11-29` y dejo de anunciar `octm`.
 */
function apartar(p: string): string {
  mkdirSync(DIR_BACKUPS, { recursive: true });
  const base = join(DIR_BACKUPS, `${basename(p)}.bak-${new Date().toISOString().slice(0, 10)}`);
  let destino = base;
  let n = 2;
  while (existsSync(destino)) destino = `${base}-${n++}`;
  renameSync(p, destino);
  return destino;
}

function estado(): { instalado: boolean; ok: boolean; detalle: string } {
  if (!existsSync(DESTINO)) return { instalado: false, ok: false, detalle: "no esta instalado" };
  const mismo = mismoContenido(DESTINO);
  const tieneSkill = existsSync(join(DESTINO, "SKILL.md"));
  return {
    instalado: true,
    ok: mismo && tieneSkill,
    detalle: mismo
      ? tieneSkill
        ? `apunta al repositorio (${destinoReal(DESTINO)})`
        : "apunta al repositorio pero no hay SKILL.md"
      : `ocupado por otra cosa (${destinoReal(DESTINO)})`,
  };
}

function uso(): string {
  return [
    "uso: install-skill.ts [--target <dir>] [--check] [--uninstall] [--force]",
    "",
    `origen  : ${ORIGEN}`,
    `destino : ${DESTINO}`,
    `id      : ${ID}`,
  ].join("\n");
}

// ---------------------------------------------------------------------------------------------
// --check: solo informa. No escribe nada.
// ---------------------------------------------------------------------------------------------
if (CHECK) {
  const e = estado();
  console.log(uso());
  console.log("");
  console.log(`estado: ${e.ok ? "instalada y correcta" : e.detalle}`);
  if (e.ok) {
    console.log(`cargar : skill({ id: "${ID}" })`);
    console.log("aviso  : opencode recarga las skills al guardar la config; /reload fuerza el ciclo.");
  }
  process.exit(e.ok ? 0 : 1);
}

// ---------------------------------------------------------------------------------------------
// --uninstall: quita lo instalado. Nunca toca el repositorio.
// ---------------------------------------------------------------------------------------------
if (UNINSTALL) {
  if (!existsSync(DESTINO)) {
    console.log(uso());
    console.log("");
    console.log("estado: no hay nada instalado en el destino.");
    process.exit(0);
  }
  if (esEnlace(DESTINO)) {
    if (!mismoContenido(DESTINO)) {
      console.error(`install-skill: el enlace del destino apunta a otro sitio (${destinoReal(DESTINO)}). No se toca.`);
      process.exit(1);
    }
    // Borrar un junction borra el enlace, no lo que hay detras: medido en Bun sobre Windows.
    rmSync(DESTINO, { recursive: true, force: true });
    console.log(`desinstalada: ${DESTINO} (el repositorio no se ha tocado)`);
    process.exit(0);
  }
  if (!FORCE) {
    console.error(`install-skill: en el destino hay un directorio real, no un enlace:`);
    console.error(`  ${DESTINO}`);
    console.error("No se borra nada. Con --force se aparta con un backup con fecha, tampoco se borra.");
    process.exit(1);
  }
  const backup = apartar(DESTINO);
  console.log(`desinstalada: ${DESTINO}`);
  console.log(`lo que habia ahi se aparto en ${backup} (no se borro nada).`);
  process.exit(0);
}

// ---------------------------------------------------------------------------------------------
// El destino ya existe.
// ---------------------------------------------------------------------------------------------
if (existsSync(DESTINO)) {
  const e = estado();
  if (e.ok && !FORCE) {
    console.log(uso());
    console.log("");
    console.log(`estado: ya instalada, ${e.detalle}. No se toca nada.`);
    console.log(`cargar : skill({ id: "${ID}" })`);
    process.exit(0);
  }
  if (e.ok && FORCE) {
    // Es un enlace a este repositorio: un junction no tiene contenido propio, asi que
    // apartarlo no conservaria nada. Se borra el enlace: medido en Bun sobre Windows,
    // rmSync de un junction borra el enlace y no lo que hay detras.
    rmSync(DESTINO, { recursive: true, force: true });
    console.log(`el enlace previo se retiro (no tenia contenido propio: era un enlace).`);
  } else {
    // hay algo que NO es nuestro: no se borra, se aparta
    if (!FORCE) {
      console.error(`install-skill: el destino ya existe y no es un enlace a este repositorio:`);
      console.error(`  ${DESTINO}`);
      console.error("No se toca nada. Si lo que hay ahi no vale, quitalo a mano y vuelve a ejecutar.");
      process.exit(1);
    }
    const backup = apartar(DESTINO);
    console.log(`lo que habia en el destino se aparto en ${backup} (no se borro nada).`);
  }
}

// ---------------------------------------------------------------------------------------------
// Crear el destino.
// ---------------------------------------------------------------------------------------------
if (!existsSync(raizSkills)) mkdirSync(raizSkills, { recursive: true });

if (process.platform === "win32") {
  // mklink /J es un junction: no necesita permisos de administrador.
  const { execFileSync } = await import("node:child_process");
  try {
    execFileSync("cmd", ["/c", "mklink", "/J", DESTINO, ORIGEN], { stdio: "ignore" });
  } catch (e) {
    console.error(`install-skill: no se pudo crear el junction: ${String(e).slice(0, 200)}`);
    process.exit(1);
  }
} else {
  symlinkSync(ORIGEN, DESTINO, "dir");
}
console.log(`enlazado: ${DESTINO} -> ${ORIGEN}`);

// ---------------------------------------------------------------------------------------------
// Verificacion: la instalacion no se da por buena sin comprobar.
// ---------------------------------------------------------------------------------------------
const final = estado();
if (!final.ok) {
  console.error(`install-skill: la instalacion no verifica: ${final.detalle}`);
  process.exit(1);
}

console.log("");
console.log(`instalada : ${DESTINO}`);
console.log(`id        : ${ID}`);
console.log(`cargar    : skill({ id: "${ID}" })`);
console.log("aviso     : opencode recarga las skills al guardar la config; /reload fuerza el ciclo.");
