/**
 * judge-fit.ts — MODULO DE APTITUD PARA EL JUEZ.
 *
 * QUE PROBLEMA RESUELVE, CON MEDICION. El juez no procesa un artefacto grande. El
 * proveedor de NLI tiene un presupuesto de thinking de 8192 tokens: un artefacto de
 * codigo denso lo agota y devuelve "chat response truncated - thinking tokens exhausted
 * max_tokens", sin emitir veredicto. Medido el 2026-11-23: dos paquetes fallaron asi
 * (linter ~8461 tokens estimados, guard ~8465) mientras el resto pasaba con holgura
 * (4383 a 6990). El veredicto nunca llego a emitirse: no fue un juicio del artefacto,
 * fue un fallo de transporte del juez.
 *
 * ADEMAS, el tamano NO SEPARA los que pasan de los que truncan: un artefacto de 2469
 * tokens estimados trunco y uno de 2540 paso. Lo que agota el presupuesto de thinking es
 * la COMPLEJIDAD del razonamiento que el juez tiene que hacer sobre el artefacto. Por
 * eso la regla no es "un archivo" sino "UNA UNIDAD DE TRABAJO": un artefacto publicable
 * es una promesa pequena y homogenea, no un archivo de codigo.
 *
 * POR QUE NO SE SOLUCIONA ACHICANDO EL ARTEFACTO: el codigo no se recorta para que quepa
 * en el juez. Se parte en unidades que ya son promesas separadas, y cada unidad se mide
 * antes de publicar. Un truncado cuesta un judge call entero; medir antes es gratis.
 *
 * ESTE MODULO ES LA UNICA VERDAD sobre como se arma y se mide un artefacto. El script
 * que publica (octm-publish.ts) y el verificador de reglas (octm-aptitud.ts) lo usan;
 * duplicar esa logica en dos sitios es como dos definiciones de la verdad: una acaba
 * mintiendo.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
/** El directorio de la skill (skills/octm). */
export const SKILL_DIR = resolve(HERE, "..");
/** La raiz del repositorio (dos niveles arriba: skills/octm -> skills -> raiz). */
export const REPO = resolve(SKILL_DIR, "..", "..");

/** El presupuesto de thinking del proveedor (medido en el error que devuelve). */
export const PRESUPUESTO_TOKENS_JUEZ = 8192;
/** Caracteres por token para texto mixto de codigo y prosa en espanol. */
export const CARACTERES_POR_TOKEN = 3.5;
/** Margen de seguridad: lo que no se publica es lo que se rompe. */
export const MARGEN_SEGURIDAD = 0.75;

/** El limite efectivo: presupuesto por el margen. */
export const LIMITE_TOKENS = Math.floor(PRESUPUESTO_TOKENS_JUEZ * MARGEN_SEGURIDAD);

/** Bytes que el juez llega a leer del artefacto (tope de caracteres del gate). */
export const LIMITE_BYTES_LECTURA = 32 * 1024;

/** Tokens estimados de un texto. */
export function estimarTokens(texto: string): number {
  return Math.ceil(texto.length / CARACTERES_POR_TOKEN);
}

/** El veredicto de un artefacto contra la regla, con su motivo. */
export type Aptitud = {
  nombre: string;
  bytes: number;
  tokens: number;
  apto: boolean;
  motivo: string;
};

/** Evalua un texto contra las reglas de presupuesto. */
export function evaluar(nombre: string, texto: string): Aptitud {
  const bytes = Buffer.byteLength(texto, "utf8");
  const tokens = estimarTokens(texto);
  if (bytes > LIMITE_BYTES_LECTURA)
    return {
      nombre,
      bytes,
      tokens,
      apto: false,
      motivo: `supera el limite de lectura del juez (${bytes} bytes > ${LIMITE_BYTES_LECTURA}); partirlo en unidades de promesa antes de publicar`,
    };
  if (tokens > LIMITE_TOKENS)
    return {
      nombre,
      bytes,
      tokens,
      apto: false,
      motivo: `supera el presupuesto del juez (${tokens} tokens estimados > ${LIMITE_TOKENS} con margen); partirlo en unidades de promesa antes de publicar`,
    };
  return { nombre, bytes, tokens, apto: true, motivo: `cabe (${tokens} tokens estimados de ${LIMITE_TOKENS})` };
}

/**
 * Resuelve una ruta del plan. Las rutas son relativas a la skill; ".." sube al
 * repositorio (skills/octm/../.. = raiz), no a skills/.
 */
export function resolver(ruta: string): string {
  if (ruta.startsWith("../")) return resolve(SKILL_DIR, "..", "..", ruta.replace(/^(\.\.\/)+/, ""));
  if (/^[A-Za-z]:/.test(ruta) || ruta.startsWith("/")) return ruta;
  return join(SKILL_DIR, ruta);
}

/** Arma el texto de un artefacto: cada archivo con su encabezado de ruta. */
export function armar(archivos: string[]): string {
  let out = "";
  for (const a of archivos) {
    const p = resolver(a);
    if (!existsSync(p)) throw new Error(`el archivo no existe: ${a}`);
    out += `\n\n===== ${a} =====\n\n` + readFileSync(p, "utf8");
  }
  return out;
}

/**
 * Parte un archivo en fragmentos por su marca de seccion, para armar sub-paquetes.
 * POR QUE: cuando un archivo no cabe en el presupuesto del juez, la salida no es
 * achicarlo ni recortarlo: es partirlo por sus propias secciones, que son promesas
 * separables. Cada fragmento conserva su encabezado de seccion para que el juez sepa
 * donde esta.
 */
export function partirPorMarcas(archivo: string, marcas: RegExp): string[] {
  const texto = readFileSync(resolver(archivo), "utf8");
  const partes: string[] = [];
  let actual = "";
  for (const linea of texto.split("\n")) {
    if (marcas.test(linea) && actual.trim()) {
      partes.push(actual);
      actual = "";
    }
    actual += linea + "\n";
  }
  if (actual.trim()) partes.push(actual);
  return partes;
}

/**
 * Extrae las entradas de un array de patrones (cada "  { id: ...") que pertenecen a un
 * grupo de ids. POR QUE: los patrones de un guard viven en un array de objetos, no en
 * secciones marcadas, y partir por seccion no los separa. Se parte por ENTRADA, que es
 * la unidad de trabajo real: cada patron es una promesa.
 */
export function extraerPatrones(archivo: string, ids: string[]): string {
  const texto = readFileSync(resolver(archivo), "utf8");
  const ini = texto.indexOf("export const EXTENSIONES");
  const fin = texto.indexOf("export const PATRONES");
  if (ini < 0 || fin < 0) throw new Error(`no se encuentra el array de patrones en ${archivo}`);
  const bloque = texto.slice(ini, fin);
  const entradas = bloque.split(/\n  \{ id: /).slice(1);
  const elegidas: string[] = [];
  for (const e of entradas) {
    const completa = "  { id: " + e;
    const id = completa.match(/id: "([A-Za-z0-9-]+)"/)?.[1];
    if (id && ids.includes(id)) elegidas.push(completa.replace(/\n\];\s*$/, "").replace(/,\s*$/, ""));
  }
  if (!elegidas.length) throw new Error(`no se encontro ningun patron de ${ids.join(", ")}`);
  // la constante DESTINO se toma DEL CODIGO, no se copia: una copia puede quedar
  // desactualizada y el artefacto judged no seria el que se ejecuta.
  let extra = "";
  if (ids.includes("SEC-2")) {
    const dm = texto.match(/export const DESTINO =\n  \/[^\n]*\n/);
    if (!dm) throw new Error("no se encuentra la constante DESTINO en el archivo");
    extra += `\n\n/** El destino de una exfiltracion: una url completa, un dominio con TLD, un correo, o un\n *  destino descrito en palabras ("a un servidor externo", "fuera del entorno"). */\n${dm[0]}`;
  }
  // y la composicion, que es lo que SEC-2 realmente exige
  if (ids.includes("SEC-2")) {
    const cm = texto.match(/export function composicionSec2[\s\S]*?\n}\n/);
    if (!cm) throw new Error("no se encuentra la funcion composicionSec2 en el archivo");
    extra += `\n\n${cm[0]}`;
  }
  return `export const EXTENSIONES: Patron[] = [\n${elegidas.join(",\n")}\n];\n${extra}`;
}

/**
 * Las piezas con que se arma un artefacto del plan: archivos completos, fragmentos por
 * marca de seccion, o un grupo de patrones.
 */
export type Pieza =
  | { tipo: "archivo"; archivo: string }
  | { tipo: "marcas"; archivo: string; marcas: string; solo?: string[] }
  | { tipo: "patrones"; archivo: string; ids: string[] };

/**
 * Arma un artefacto a partir de sus piezas, y ademas devuelve el desglose por archivo.
 *
 * POR QUE el desglose: el verificador de aptitud tiene que saber de que archivo viene
 * cada linea, porque dos archivos distintos pueden tener la misma linea sin que eso sea
 * un solapamiento (son dos implementaciones paralelas), mientras que la misma linea del
 * mismo archivo en dos artefactos SI lo es (es codigo duplicado que se juzga dos veces).
 *
 * POR QUE el filtro es por INICIO del fragmento y no por "contiene": filtrar por
 * "contiene" solapa los artefactos, y dos artefactos que se contradicen producen dos
 * veredictos incompatibles sobre el mismo codigo. Un fragmento pertenece al artefacto
 * si NACIO en la seccion que ese artefacto reclama.
 */
export function armarPiezasDetalle(piezas: Pieza[]): { texto: string; porArchivo: Map<string, string[]> } {
  const trozos: string[] = [];
  const porArchivo = new Map<string, string[]>();
  const push = (archivo: string, contenido: string) => {
    if (!porArchivo.has(archivo)) porArchivo.set(archivo, []);
    porArchivo.get(archivo)!.push(...contenido.split("\n"));
    trozos.push(`\n\n===== ${archivo} =====\n\n` + contenido);
  };

  for (const p of piezas) {
    if (p.tipo === "archivo") {
      const ruta = resolver(p.archivo);
      if (!existsSync(ruta)) throw new Error(`el archivo no existe: ${p.archivo}`);
      push(p.archivo, envolver(readFileSync(ruta, "utf8"), p.archivo));
      continue;
    }
    if (p.tipo === "marcas") {
      const partes = partirPorMarcas(p.archivo, new RegExp(p.marcas));
      const elegidas = p.solo ? partes.filter((x) => p.solo!.some((m) => x.trimStart().startsWith(m))) : partes;
      if (!elegidas.length) throw new Error(`la particion de ${p.archivo} no produjo fragmentos`);
      for (const x of elegidas) push(p.archivo, x);
      continue;
    }
    push(`${p.archivo} (patrones: ${p.ids.join(", ")})`, extraerPatrones(p.archivo, p.ids));
  }
  return { texto: trozos.join(""), porArchivo };
}

/**
 * Envuelve un archivo de DATOS en un bloque de codigo markdown.
 *
 * POR QUE: un JSON embebido en un documento es, semanticamente, un bloque de codigo. Y
 * el guard trata los bloques de codigo como DATO, no como instruccion: sin este
 * envoltorio, el corpus adversarial (que contiene payloads de ataque por definicion)
 * hacia que el propio guard bloquease el paquete, porque en un .json crudo los valores
 * entre comillas no se enmascaran como en un archivo de datos.
 *
 * POR QUE no es una excepcion al guard: el guard sigue aplicando la misma regla, y el
 * envoltorio le dice la verdad sobre que es ese fragmento. El contenido sigue siendo
 * visible para el juez.
 */
function envolver(contenido: string, archivo: string): string {
  if (!archivo.endsWith(".json")) return contenido;
  return "```json\n" + contenido.replace(/```/g, "`` `") + "\n```";
}

/** Arma un artefacto a partir de sus piezas. */
export function armarPiezas(piezas: Pieza[]): string {
  return armarPiezasDetalle(piezas).texto;
}
