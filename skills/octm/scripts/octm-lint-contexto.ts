/**
 * octm-lint-contexto.ts — el contexto compartido del linter.
 *
 * QUE CONTIENE y por que vive aqui: los tipos que comparten los modulos de reglas, la
 * funcion que registra un hallazgo, el recorrido de archivos y el estado mutable que
 * carga el modulo de datos y leen los demas.
 *
 * POR QUE el estado es un objeto y no un "export let": en ESM un binding reexportado
 * no se puede asignar desde otro modulo, asi que el que carga el dato y el que lo lee
 * no podrian ser modulos distintos. Un objeto mutable es la forma correcta de
 * compartirlo.
 */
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
 *  L11 Concordancia de articulo y genero, en las DOS direcciones ("el"+femenino,
 *      "la"+masculino). PUNTO CIEGO: es una lista de sustantivos, no un lexicon con
 *      genero; lo que no esta en las listas NO se comprueba.
 *  L12 Palabras pegadas y tokens ajenos. La pegada se detecta cuando la palabra se
 *      parte en dos que aparecen sueltas en ESTE repo y no es terminador ingles; el token
 *      ajeno es una palabra larga sin vocales.
 *  L13 La matriz en .md coincide con el dato: los campos se EXTRAEN y se comparan
 *      enteros (senal, punto ciego, criterio de salida y roles).
 *  L14 El ledger cubre toda url citada en los .md, con fecha, hash y la afirmacion que
 *      sostiene; bloqueada por el guard es error, bloqueada por el muro del vendor exige nota.
 *  L15 El documento de seguridad coincide con el dato de amenazas: nombre, criterio de
 *      salida, guard y cobertura, extraidos y comparados enteros.
 *  L16 El corpus adversarial tiene casos que DEBEN bloquearse y casos que NO deben,
 *      con veredicto esperado valido; y el linter EJECUTA el selfcheck del guard.
 *  L17 El arte ASCII de la documentacion vive en bloques de codigo y sus columnas
 *      cuadran. Un arte roto es TEXTO PERFECTO: no hay ni ruta rota ni secreto que lo
 *      delate, y el defecto solo se ve en pantalla.
 *
 * SALIDA: errores (exit 1) y avisos (exit 0; con --strict tambien fallan los avisos).
 */

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, "..", "..", "..");
export const SKILL_DIR = join(REPO, "skills", "octm");
export const SELF = relative(REPO, fileURLToPath(import.meta.url)).replace(/\\/g, "/");

export type Finding = { file: string; line: number; sev: "error" | "aviso"; code: string; msg: string };
export const findings: Finding[] = [];
export const add = (file: string, line: number, sev: "error" | "aviso", code: string, msg: string) =>
  findings.push({ file: relative(REPO, file).replace(/\\/g, "/"), line, sev, code, msg });

export const STRICT = process.argv.includes("--strict");
export const SKIP_DIRS = new Set([".git", "node_modules", "dist", "out", "coverage", ".tmp"]);
export const TEXT_EXT = new Set([".md", ".ts", ".json", ".toml", ".yml", ".yaml", ".txt"]);

/** Los archivos del repositorio que el linter recorre. Vive en el contexto porque lo
 *  usan el escaneo de texto y el reporte, que estan en modulos distintos. */
export const files = walk(REPO);

export function walk(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (SKIP_DIRS.has(e)) continue;
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else if (TEXT_EXT.has(extname(p))) acc.push(p);
  }
  return acc;
}

export type Canon = {
  servidores: Record<string, { estado: string; total: number; vivas: string[]; deprecadas: string[]; congeladas: string[] }>;
};
export type Roles = { roles: Array<{ id: string; impl: Record<string, string[]> }> };
export type Intents = {
  intenciones: Array<{
    id: string;
    nombre: string;
    senal: string;
    punto_ciego: string;
    criterio_salida: string;
    rol_principal: string;
    rols_apoyo?: string[];
  }>;
};

/** El dato que carga el modulo de datos y leen los demas. */
export const estado: { canon: Canon | null; roles: Roles | null; intents: Intents | null } = {
  canon: null,
  roles: null,
  intents: null,
};
