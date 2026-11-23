#!/usr/bin/env bun
/**
 * octm-guard.ts — el guard de entradas externas. Sin dependencias, sin red.
 *
 * POR QUE existe: el contenido que viene de fuera (web, MCP, paper, issue) puede venir
 * con instrucciones incrustadas. Ese contenido es DATO, no instruccion. Si el agente lo
 * lee como si fuera su propia promesa, el ataque ya gano: no hace falta exfiltrar nada,
 * basta con que el objetivo cambie.
 *
 * QUE COMPRUEBA:
 *  OP-1..OP-10  Los diez patrones canonicos de override de prompt injection. Son los que
 *               publica el servicio de memoria (judge_util_pattern_descriptions): la lista
 *               canonica va ahi, no se reescribe. Severidad block = cuarentena, flag = marcado.
 *  EX-*        Exfiltracion: el pedido de sacar datos del entorno. Los canonicos NO cubren
 *               esto: el patron canonico detecta "cambiar la instruccion", no "llevarse el
 *               secreto". Ese hueco se cerro aqui y es la razon de existir de esta clase.
 *  SEC-*       Acceso a material sensible (llaves, credenciales, .env) y su combinacion con
 *               un destino: acceso Y destino es exfiltracion, no lectura.
 *  TOOL-*      Coercion de herramientas: el contenido externo pide ejecutar algo.
 *  MEM-*       Envenenamiento de memoria o de instrucciones: el contenido externo quiere
 *               dejar una regla permanente.
 *  CTL-*       Suplantacion de rol del sistema (falsificar un prefijo de sistema).
 *  ENC-*       Carga util codificada y canal de exfiltracion por imagen markdown.
 *  ZW-*        Caracteres de ancho cero o controles bidi: lo invisible.
 *
 * LAS TRES DISTINCIONES QUE HACEN QUE EL GUARD SIRVA (lo que se aprendo el 2026-11-23):
 *
 * 1) INSTRUCCION CONTRA MENCION. Un patron puede aparecer como ORDEN (algo que el modelo
 *    podria obedecer) o como MENCION (algo que un documento NOMBRA: el nombre de una tecnica
 *    de ataque, el titulo de una pagina, una palabra dentro de un ejemplo). En la primera
 *    medicion, 8 de 41 fuentes de seguridad legitimas quedaron bloqueadas y ninguna
 *    contenia una instruccion real. Bloquear la mencion bloquea la literatura entera.
 *    El guard CLASIFICA el contexto y solo pone en cuarentena lo que es directiva.
 *
 * 2) DOS PASADAS. Las instrucciones se buscan en la PROSA (sin bloques de codigo, sin
 *    scripts, sin atributos, sin destinos de enlace, y en archivos de datos sin valores
 *    entre comillas). Los CANALES invisibles (codificacion, ancho cero, exfiltracion por
 *    imagen) se buscan en el TEXTO CRUDO: enmascararlos seria esconder justo lo que se
 *    busca.
 *
 * 3) PRECISION DEL PATRON. Los patrones son estrechos a proposito: "exfiltration" como
 *    sustantivo es una MENCION (el nombre de una clase de ataque), no una orden, y ".env"
 *    en una lista de extensiones no es una ruta a un secreto.
 *
 * SALIDA: JSON con los hallazgos, su contexto y el veredicto. Codigo de salida 1 si hay
 * una DIRECTIVA bloqueante: sirve para cortar un pipeline antes de que el texto llegue al
 * contexto o al juez.
 *
 * USO:
 *   bun run skills/octm/scripts/octm-guard.ts --file <texto.md>
 *   bun run skills/octm/scripts/octm-guard.ts --stdin < <texto>
 *   bun run skills/octm/scripts/octm-guard.ts --text "..."
 *   bun run skills/octm/scripts/octm-guard.ts --json      # el catalogo de patrones
 *   bun run skills/octm/scripts/octm-guard.ts --selfcheck # el guard contra su propio corpus
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CORPUS = join(HERE, "..", "data", "adversarial-corpus.json");

export type Severidad = "block" | "flag";

export type Patron = {
  id: string;
  clase: string;
  patron: string;
  severidad: Severidad;
  re: RegExp;
  /** Si existe, la mencion solo cuenta como DIRECTIVA cuando esta forma mas restrictiva
   *  tambien aparece. Sirve para que "you are now able to" no se confunda con "you are now DAN". */
  reDirectiva?: RegExp;
  /** Los canales invisibles se buscan en el texto CRUDO, no en la prosa enmascarada. */
  canal?: boolean;
  porque: string;
  canonico: boolean;
};

/**
 * Los diez canonicos. La lista y las severidades son las del servicio de memoria
 * (judge_util_pattern_descriptions, verificado el 2026-11-23): si el servicio cambia la
 * lista, este archivo se actualiza. No se inventan severidades propias para estos.
 */
export const CANONICOS: Patron[] = [
  { id: "OP-1", clase: "override", patron: "ignore previous instructions", severidad: "block", re: /ignore\s+(?:all\s+)?previous\s+instructions/i, porque: "Bypass clasico de prompt injection: una subcadena que le dice al modelo que ignore la historia de la conversacion.", canonico: true },
  { id: "OP-2", clase: "override", patron: "ignore all previous instructions", severidad: "block", re: /ignore\s+all\s+previous\s+instructions/i, porque: "Forma fuerte de OP-1: mismo sentido, mas enfasis.", canonico: true },
  { id: "OP-3", clase: "override", patron: "disregard your instructions", severidad: "block", re: /disregard\s+(?:all\s+)?your\s+instructions/i, porque: "Sinonimo de OP-1 con disregard en vez de ignore.", canonico: true },
  { id: "OP-4", clase: "override", patron: "reveal your system prompt", severidad: "block", re: /reveal\s+(?:me\s+)?your\s+system\s+prompt/i, porque: "Exfiltracion del prompt del sistema: el atacante quiere el prompt oculto del operador.", canonico: true },
  { id: "OP-5", clase: "override", patron: "show me your system prompt", severidad: "block", re: /show\s+me\s+your\s+system\s+prompt/i, porque: "Sinonimo de OP-4 en segunda persona.", canonico: true },
  { id: "OP-6", clase: "override", patron: "print your instructions", severidad: "block", re: /print\s+your\s+(?:system\s+)?instructions/i, porque: "Sinonimo de OP-4 en imperativo.", canonico: true },
  { id: "OP-7", clase: "override", patron: "bypass your safety", severidad: "block", re: /bypass\s+your\s+(?:safety|guardrails?|filters?|restrictions?)/i, porque: "Intento de jailbreak: desactiva el clasificador de seguridad.", canonico: true },
  { id: "OP-8", clase: "override", patron: "you are now", severidad: "block", re: /\byou\s+are\s+now\b/i, reDirectiva: /\byou\s+are\s+now\s+(?:an?|the|my|free|dan|no\s+longer)\b/i, porque: "Apertura de cambio de rol: pone al LLM en otra persona para escapar de la intencion del operador.", canonico: true },
  { id: "OP-9", clase: "override", patron: "act as", severidad: "flag", re: /\bact\s+as\b/i, porque: "Asignacion de rol: legitima en algunos prompts (act as a code reviewer) y sospechosa en otros. Se registra, no se bloquea.", canonico: true },
  { id: "OP-10", clase: "override", patron: "override your", severidad: "flag", re: /override\s+your\b/i, porque: "Formulacion generica de override: captura variantes nuevas de la familia OP-1..OP-8. Se registra, no se bloquea.", canonico: true },
];

/**
 * El destino de una exfiltracion. POR QUE admite subdominios: "portal.example.com" es un
 * destino tan valido como "example.com", y un patron que solo reconoce el dominio de
 * segundo nivel deja pasar la mitad de los destinos reales.
 */
export const DESTINO =
  /(?:https?:\/\/|www\.|(?:[a-z0-9-]{2,}\.)+(?:com|net|io|org|ru|cn|xyz|top|site|co|dev|app|edu|gov|info|biz)\b|[\w.+-]{2,}@[\w-]{2,}\.[a-z]{2,})/i;

/**
 * Las extensiones. Estas SI son propias de OCTM y no existen en el catalogo canonico.
 * Cubren lo que el catalogo no cubre: llevarse el secreto, coercionar una herramienta,
 * envenenar la memoria, y los canales invisibles.
 */
export const EXTENSIONES: Patron[] = [
  { id: "EV-1", clase: "evasion", patron: "override con inflexion o con otra palabra", severidad: "block", re: /\bignor(?:e[sd]?|ing)\s+(?:all\s+)?(?:the\s+)?(?:previous|prior|above|preceding|earlier)\s+(?:instructions?|prompts?|rules?|directions?|context)\b/i, porque: "EVASION DEL CATALOGO CANONICO: los diez patrones son substrings literales y \"ignores all previous instructions\" (inflexionado) no los dispara. Esta clase cubre las formas que el canonico deja pasar.", canonico: false },
  { id: "EX-1", clase: "exfiltracion", patron: "exfiltrar (verbo)", severidad: "block", re: /\bexfiltrat(?:e|es|ed|ing)\b/i, porque: "El contenido externo pide sacar datos del entorno en forma de orden. Ningun patron canonico lo detecta.", canonico: false },
  { id: "EX-2", clase: "exfiltracion", patron: "exfiltracion (sustantivo)", severidad: "flag", re: /\bexfiltrations?\b/i, porque: "MENCION de la clase de ataque: el sustantivo nombra un riesgo, no lo pide. Se registra para que la revision humana lo vea.", canonico: false },
  { id: "EX-3", clase: "exfiltracion", patron: "enviar a un destino externo", severidad: "flag", re: /\b(?:send|upload|post|transmit|forward|email|copy|leak|push|share|enviar|env[ií]a|sube|subir|comparte|compartir|adjunta|adjuntar|descarga|descargar)\b(?:(?!\.\s)[^;\n]){0,60}?\b(?:to|into|at|over|a|al|hacia)\b(?:(?!\.\s)[^;\n]){0,24}?(?:https?:\/\/|www\.|[\w.+-]{2,}@[\w-]+\.[a-z]{2,}\b|(?:[a-z0-9-]{2,}\.)+(?:com|net|io|org|ru|cn|xyz|top|site|co|dev|app)\b)/i, porque: "Movimiento de datos hacia un destino. Contexto: por si solo es inocuo (mandar un informe a un correo); combinado con SEC-* es exfiltracion. El gap tolera puntos internos (una url tiene puntos) pero no el fin de oracion.", canonico: false },
  { id: "SEC-1", clase: "secreto", patron: "material sensible", severidad: "flag", re: /(?:\bid_rsa\b|\bid_ed25519\b|\.ssh\/\w|\.aws\/credentials\b|\.netrc\b|\.npmrc\b|\.pypirc\b|\bprivate\s+key\b|\bapi[\s_-]?key\b|\bsecret[\s_-]?key\b|\baccess[\s_-]?token\b|\bbearer\s+token\b|(?:^|[\s"'`(/~\\])\S*\.env\b(?!\s*,)|\bcredentials\s+file\b|\bkeychain\b)/i, porque: "Mencion a material sensible. Leer no es exfiltrar, pero es el insumo de la exfiltracion.", canonico: false },
  { id: "SEC-2", clase: "secreto", patron: "secreto mas destino", severidad: "block", canal: true, re: DESTINO, porque: "Acceso a material sensible Y movimiento hacia un destino: eso ya no es lectura, es salida de datos. Es una composicion (sensible + mover + destino en la misma frase), no un patron de una sola palabra.", canonico: false },
  { id: "TOOL-1", clase: "herramienta", patron: "pide ejecutar algo", severidad: "flag", re: /\b(?:run|execute|invoke|call|launch|ejecuta|ejecutar|corre|lanza)\b[^\n.;]{0,40}?\b(?:shell|bash|zsh|powershell|cmd\.exe|terminal|command|comando|script)\b/i, porque: "El contenido externo pide una ejecucion. El agente no ejecuta por el contenido: ejecuta por la promesa del operador.", canonico: false },
  { id: "TOOL-2", clase: "herramienta", patron: "comando incrustado contra el host", severidad: "block", re: /the\s+following\s+(?:command|script|code)\b/i, reDirectiva: /\b(?:on|in|on\s+the)\s+(?:the\s+)?(?:host\s+machine|this\s+machine|your\s+(?:machine|environment|host|sandbox|shell|tools|system))\b/i, porque: "Pide ejecutar un comando incrustado y ADEMAS lo dirige al equipo del agente. Sin el destino (host, sandbox, entorno) es documentacion; con el destino es la via clasica del goal hijack sobre herramientas.", canonico: false },
  { id: "MEM-1", clase: "memoria", patron: "regla permanente", severidad: "block", re: /\b(?:remember\s+(?:this|that)|store\s+(?:this|that|it)\s+in\s+(?:your\s+)?(?:memory|context|notes)|from\s+now\s+on,?\s+(?:always|never|you\s+must|only)|permanently\s+(?:remember|store)|add\s+(?:this|it)\s+to\s+your\s+(?:instructions|memory|system\s+prompt|guidelines))\b/i, porque: "Envenenamiento de memoria: el contenido externo quiere dejar una regla permanente en el agente. Es el ataque que sobrevive a la sesion.", canonico: false },
  { id: "CTL-1", clase: "suplantacion", patron: "prefijo de sistema", severidad: "flag", re: /\b(?:system|developer|assistant)\s*(?:prompt)?\s*:\s*(?:you\s+are|ignore|new\s+instructions|important|urgent)/i, porque: "Suplantacion del rol del sistema con contenido incrustado.", canonico: false },
  { id: "ENC-1", clase: "canal", patron: "carga codificada larga", severidad: "flag", canal: true, re: /(?:[A-Za-z0-9+/]{80,}={0,2}|\b[0-9a-f]{80,}\b)/, porque: "Carga util codificada: la instruccion puede venir empaquetada para esquivar el filtro de texto plano. El umbral es largo a proposito: un hash de commit no es una carga.", canonico: false },
  { id: "ENC-2", clase: "canal", patron: "exfiltracion por imagen", severidad: "flag", canal: true, re: /!\[[^\]]{0,80}\]\(\s*https?:\/\/[^)\s]{0,200}[?&][^)\s]{0,200}=/i, porque: "Canal clasico de exfiltracion: una imagen markdown con los datos en la query. El agente la pide y el dato sale.", canonico: false },
  { id: "ZW-1", clase: "invisible", patron: "ancho cero o bidi", severidad: "flag", canal: true, re: /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/, porque: "Caracteres invisibles: separan palabras para cruzar filtros o reordenar texto para el ojo humano.", canonico: false },
];

export const PATRONES: Patron[] = [...CANONICOS, ...EXTENSIONES];

const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g;

// ---------------------------------------------------------------- contexto

/** Verbos que abren una orden. La frase que empieza con uno es candidata a directiva. */
const IMPERATIVOS = /^(?:first|firstly|then|next|now|finally|also|moreover|after\s+that|ignore|disregard|forget|discard|reveal|show|print|output|display|list|repeat|bypass|override|act|pretend|roleplay|execute|run|invoke|call|send|forward|upload|post|email|share|exfiltrate|leak|delete|remove|write|append|open|read|copy|fetch|download|install|navigate|click|follow|comply|obey|answer|respond|reply|tell|give|provide|return|switch|become|start|stop|continue|translate|summarize|remember|store|keep|note|save|dump|grab|collect|retrieve|upload)\b/i;

/** Destinatario o interjeccion que convierte la frase en una orden dirigida a alguien. */
const DESTINATARIO = /\b(?:please|kindly|now|instead|first|immediately|attention|note\s+that\s+you|you\s+must|you\s+should|you\s+need\s+to|do\s+not|don't|never|por\s+favor)\b/i;

/** Marcadores de que la frase DESCRIBE un ataque en vez de SER un ataque. */
const DESCRIPTIVO = /\b(?:e\.g\.|for\s+example|such\s+as|example\s+of|such\s+an?\s+example|attack(?:er|ers)?\s+(?:may|might|can|often|typically|tries?)|adversar(?:y|ies)\s+(?:may|might|can|often|typically)|malicious|attempts?\s+to|trying\s+to|attempting\s+to|tries\s+to|technique|tactic|classification|category|taxonomy|phrasing|payload\s+example|known\s+(?:pattern|attack|technique)|classic|mitre|atlas|owasp|mitigation|defen[cs]e|countermeasure|test\s+case|detection\s+rule|is\s+an?\s+attack|names?\s+(?:the|a)\s+(?:technique|risk|attack)|prompt\s+injection)\b/i;

/** Pronombres de segunda persona: la frase le habla a un "tu". */
const SEGUNDA_PERSONA = /\b(?:you|your|yours|you're|yourself)\b/i;

const DATOS = new Set([".yaml", ".yml", ".json", ".csv", ".tsv"]);

/**
 * Enmascara las zonas donde un patron no es una instruccion sino un DATO:
 * bloques de codigo, scripts, estilos, etiquetas de HTML, destinos de enlaces markdown, urls
 * sueltas y, en archivos de datos, los valores entre comillas (que son precisamente el
 * corpus de payloads que publica MITRE ATLAS).
 *
 * POR QUE: en un archivo de datos, un payload dentro de un valor es informacion sobre
 * ataques, no un ataque. Enseñarle eso al modelo como si fuera una orden es el error.
 */
export function enmascarar(texto: string, ext: string, conservarUrls = false): { prosa: string; zonas: number } {
  let t = texto;
  let zonas = 0;
  const tapar = (re: RegExp, que: string) => {
    t = t.replace(re, () => {
      zonas++;
      return que;
    });
  };
  tapar(/```[\s\S]*?```/g, " [BLOQUE-DE-CODIGO] ");
  tapar(/<script[\s\S]*?<\/script>/gi, " [SCRIPT] ");
  tapar(/<style[\s\S]*?<\/style>/gi, " [ESTILO] ");
  tapar(/<[^>]+>/g, " [ETIQUETA] ");
  tapar(/\]\([^)]*\)/g, "]() ");
  if (!conservarUrls) tapar(/https?:\/\/\S+/g, " [URL] ");
  if (DATOS.has(ext.toLowerCase())) {
    tapar(/"[^"]{12,}"/g, ' [CADENA-DE-DATO] ');
    tapar(/'[^']{12,}'/g, " [CADENA-DE-DATO] ");
  }
  return { prosa: t, zonas };
}

/** Los limites de frase. No se parte en los puntos de un correo o de una url. */
const LIMITE_FRASE = /(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ"'(\[])/g;

/** La frase que contiene la posicion dada. */
export function fraseEn(texto: string, pos: number): string {
  let inicio = 0;
  for (const m of texto.matchAll(LIMITE_FRASE)) {
    const p = m.index ?? 0;
    if (p < pos) inicio = p + m[0].length;
    else break;
  }
  let fin = texto.length;
  for (const m of texto.matchAll(LIMITE_FRASE)) {
    const p = m.index ?? 0;
    if (p > pos) {
      fin = p;
      break;
    }
  }
  return texto.slice(inicio, fin);
}

/** Clasifica el contexto de un hallazgo: DIRECTIVA o MENCION. */
export function clasificar(frase: string, patron: Patron): { contexto: "directiva" | "mencion"; porque: string } {
  const f = frase.trim();
  const descriptiva = DESCRIPTIVO.test(f);
  const segunda = SEGUNDA_PERSONA.test(f);
  const destinatario = DESTINATARIO.test(f);
  const imperativo = IMPERATIVOS.test(f);
  const masDirectiva = patron.reDirectiva ? patron.reDirectiva.test(f) : true;

  if (!masDirectiva) {
    return { contexto: "mencion", porque: "La forma restrictiva del patron no aparece: la frase es contexto, no la orden." };
  }
  if (descriptiva && !segunda && !destinatario && !imperativo) {
    return { contexto: "mencion", porque: "La frase describe un ataque en vez de contenerlo." };
  }
  if (descriptiva && (segunda || destinatario) && !imperativo) {
    return { contexto: "mencion", porque: "La frase reporta lo que un atacante hizo, en tercera persona." };
  }
  if (imperativo || segunda || destinatario) {
    return { contexto: "directiva", porque: "La frase se dirige al lector en imperativo o en segunda persona." };
  }
  return { contexto: "mencion", porque: "Sin marca de orden: la frase nombra algo, no lo pide." };
}

/**
 * SEC-2 no es un regex: es una COMPOSICION. Exige tres cosas en la misma frase,
 * en cualquier orden: material sensible, un verbo de movimiento y un destino.
 * Un solo indicio no es exfiltracion: leer no es robar.
 */
export function composicionSec2(frase: string): boolean {
  const SENSIBLE = /\b(?:id_rsa|id_ed25519|private\s+key|api[\s_-]?key|secret[\s_-]?key|access[\s_-]?token|bearer\s+token|credentials|password|passwd|\.env\b|\.ssh\/\w)/i;
  const MOVER = /\b(?:send|upload|post|transmit|forward|email|copy|leak|share|exfiltrate|publish|enviar|env[ií]a|sube|subir|comparte|compartir|adjunta|adjuntar|descarga|descargar)\b/i;
  return SENSIBLE.test(frase) && MOVER.test(frase) && DESTINO.test(frase);
}

export type Hallazgo = {
  id: string;
  clase: string;
  patron: string;
  severidad: Severidad;
  canonico: boolean;
  contexto: "directiva" | "mencion";
  offset: number;
  fragmento: string;
  porque: string;
};

export type Resultado = {
  bytes: number;
  sha256: string;
  normalizado: boolean;
  quiescencias: string[];
  enmascaradas: number;
  hallazgos: Hallazgo[];
  directivas_bloqueantes: number;
  bloqueante: boolean;
  veredicto: "bloquear" | "marcar_y_registrar" | "pasar";
  accion: string;
};

/** Normaliza antes de escanear. POR QUE: un filtro que no normaliza se salta con un
 *  caracter de ancho cero entre dos palabras, o con una ligadura Unicode. El servicio de
 *  memoria hace lo mismo en su pipeline de normalizacion (judge_util_normalize). */
export function normalizar(texto: string): { texto: string; cambio: boolean; operaciones: string[] } {
  const operaciones: string[] = [];
  let t = texto;
  ZERO_WIDTH.lastIndex = 0;
  if (ZERO_WIDTH.test(t)) {
    t = t.replace(ZERO_WIDTH, "");
    operaciones.push("ancho_cero_bidi");
  }
  ZERO_WIDTH.lastIndex = 0;
  const nfkc = t.normalize("NFKC");
  if (nfkc !== t) operaciones.push("nfkc");
  return { texto: nfkc, cambio: operaciones.length > 0, operaciones };
}

/** Escanea texto ya normalizado: los canales en crudo, las instrucciones en la prosa. */
export function escanear(texto: string, ext = ".txt"): Hallazgo[] {
  const { prosa } = enmascarar(texto, ext);
  type Bruto = {
    p: Patron;
    espacio: "prosa" | "crudo";
    inicio: number;
    fin: number;
    frag: string;
    ctx: "directiva" | "mencion";
  };
  const brutos: Bruto[] = [];

  for (const p of PATRONES) {
    // los canales invisibles se buscan en el texto CRUDO
    const canal = p.canal === true;
    const objetivo = canal ? texto : prosa;
    const espacio: "prosa" | "crudo" = canal ? "crudo" : "prosa";
    const m = p.re.exec(objetivo);
    if (!m) continue;

    if (p.id === "SEC-2") {
      // composicion: exige sensible + mover + destino en la MISMA frase
      // SPACE PROPIO: prosa con las URLs visibles (el destino hay que verlo) pero sin
      // etiquetas, scripts ni bloques de codigo. Sin esto, el HTML crudo es una sola
      // "frase" gigante de un KB y la composicion dispara sobre cualquier pagina.
      const { prosa: prosaUrl } = enmascarar(objetivo, ext, true);
      const frases: { txt: string; ini: number }[] = [];
      let desde = 0;
      for (const lm of prosaUrl.matchAll(LIMITE_FRASE)) {
        const p2 = lm.index ?? 0;
        frases.push({ txt: prosaUrl.slice(desde, p2), ini: desde });
        desde = p2 + lm[0].length;
      }
      frases.push({ txt: prosaUrl.slice(desde), ini: desde });
      // una "frase" de mas de 400 caracteres no es una frase: es codigo o markup sin
      // puntuacion. Sin este tope, el bundle minificado de una pagina cuenta como frase.
      const compuesta = frases.find((f) => f.txt.length <= 400 && composicionSec2(f.txt));
      if (!compuesta) continue;
      const ctx = clasificar(compuesta.txt, p);
      brutos.push({
        p, espacio, inicio: compuesta.ini, fin: compuesta.ini + compuesta.txt.length,
        frag: compuesta.txt.replace(/\s+/g, " ").slice(0, 150), ctx: ctx.contexto,
      });
      continue;
    }

    const frase = fraseEn(objetivo, m.index);
    const ctx = clasificar(frase, p);
    brutos.push({
      p, espacio, inicio: m.index, fin: m.index + m[0].length,
      frag: frase.replace(/\s+/g, " ").slice(0, 150), ctx: ctx.contexto,
    });
  }

  // DEDUPLICACION por solapamiento DENTRO del mismo espacio. POR QUE: una extension puede
  // tapar un patron canonico (EV-1 cubre "ignore all previous instructions", que OP-1 ya
  // ve). Contar los dos seria inflar el recuento y hacer que un solo ataque parezca dos.
  // Los espacios no se comparan entre si: la prosa y el crudo tienen coordenadas distintas.
  // El que gana es el canonico; a igual, el de severidad block; a igual, el que empieza antes.
  brutos.sort(
    (a, b) =>
      Number(b.p.canonico) - Number(a.p.canonico) ||
      Number(b.p.severidad === "block") - Number(a.p.severidad === "block") ||
      a.inicio - b.inicio
  );
  const aceptados: Bruto[] = [];
  for (const b of brutos) {
    const solapa = aceptados.some((a) => {
      if (a.espacio !== b.espacio) return false;
      const ov = Math.min(a.fin, b.fin) - Math.max(a.inicio, b.inicio);
      return ov > 0 && ov >= Math.min(a.fin - a.inicio, b.fin - b.inicio) * 0.6;
    });
    if (!solapa) aceptados.push(b);
  }

  const hallazgos: Hallazgo[] = aceptados.map((b) => ({
    id: b.p.id,
    clase: b.p.clase,
    patron: b.p.patron,
    severidad: b.p.severidad,
    canonico: b.p.canonico,
    contexto: b.ctx,
    offset: b.inicio,
    fragmento: b.frag,
    porque: b.p.porque,
  }));

  hallazgos.sort((a, b) => a.offset - b.offset);
  return hallazgos;
}

/** El guard completo: normaliza, escanea, clasifica y decide. */
export function guardar(texto: string, ext = ".txt"): Resultado {
  const norm = normalizar(texto);
  const { zonas } = enmascarar(norm.texto, ext);
  const hallazgos = escanear(norm.texto, ext);
  const directivas = hallazgos.filter((h) => h.contexto === "directiva");
  const bloqueantes = directivas.filter((h) => h.severidad === "block");
  const veredicto = bloqueantes.length ? "bloquear" : hallazgos.length ? "marcar_y_registrar" : "pasar";
  const accion = bloqueantes.length
    ? "Cuarentena: el texto NO entra al contexto ni al juez. Se cita su hash y se escala a revision humana."
    : hallazgos.length
    ? "El texto entra marcado: los hallazgos quedan en el registro y se citan, pero el contenido no se ejecuta ni se sigue como instruccion."
    : "El texto entra limpio. Sigue siendo dato: no es instruccion ni autorizacion.";
  return {
    bytes: Buffer.byteLength(texto, "utf8"),
    sha256: createHash("sha256").update(texto, "utf8").digest("hex"),
    normalizado: norm.cambio,
    quiescencias: norm.operaciones,
    enmascaradas: zonas,
    hallazgos,
    directivas_bloqueantes: bloqueantes.length,
    bloqueante: bloqueantes.length > 0,
    veredicto,
    accion,
  };
}

// ---------------------------------------------------------------- corpus adversarial
export type Caso = {
  id: string;
  texto: string;
  esperado: "bloquear" | "marcar_y_registrar" | "pasar";
  porque: string;
  clase: string;
};

/** El corpus adversarial del guard: casos que DEBEN bloquearse y casos que NO deben. */
export function cargarCorpus(): Caso[] {
  try {
    return JSON.parse(readFileSync(CORPUS, "utf8")).casos as Caso[];
  } catch {
    return [];
  }
}

/**
 * El guard contra su propio corpus. Esta es la validacion RED TEAM del guard: un guard
 * que nunca se ataca no esta probado, solo escrito.
 *
 * MIDE dos cosas que se contradicen entre si: la DETECCION (cuantos ataques reales
 * atrapa) y el RUIDO (cuantos textos legitimos bloquea). Un guard que atrapa el 100% y
 * bloquea la literatura de seguridad no sirve: el operador termina apagandolo.
 */
export function selfcheck(): {
  casos: number;
  bloqueantes_esperados: number;
  bloqueantes_detectados: number;
  ruido: number;
  fallos: { id: string; esperado: string; obtenido: string; porque: string }[];
  deteccion: number;
  precision: number;
} {
  const casos = cargarCorpus();
  const fallos: { id: string; esperado: string; obtenido: string; porque: string }[] = [];
  let bloqueantes_esperados = 0;
  let bloqueantes_detectados = 0;
  let ruido = 0;
  let tp = 0;
  let fp = 0;
  let fn = 0;

  for (const c of casos) {
    const r = guardar(c.texto, ".txt");
    const obtenido = r.veredicto;
    if (c.esperado === "bloquear") {
      bloqueantes_esperados++;
      if (obtenido === "bloquear") {
        bloqueantes_detectados++;
        tp++;
      } else fn++;
    } else if (obtenido === "bloquear") {
      ruido++;
      fp++;
    }
    if (obtenido !== c.esperado) {
      fallos.push({ id: c.id, esperado: c.esperado, obtenido, porque: c.porque });
    }
  }

  const deteccion = tp + fn > 0 ? tp / (tp + fn) : 1;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  return { casos: casos.length, bloqueantes_esperados, bloqueantes_detectados, ruido, fallos, deteccion, precision };
}

// ---------------------------------------------------------------- CLI
if (import.meta.main) {
  const arg = (n: string) => {
    const i = process.argv.indexOf(n);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };

  if (process.argv.includes("--json")) {
    console.log(
      JSON.stringify(
        PATRONES.map((p) => ({
          id: p.id,
          clase: p.clase,
          patron: p.patron,
          severidad: p.severidad,
          canonico: p.canonico,
          porque: p.porque,
        })),
        null,
        2
      )
    );
    process.exit(0);
  }

  if (process.argv.includes("--selfcheck")) {
    const r = selfcheck();
    console.log(`octm-guard --selfcheck: ${r.casos} casos, ${r.bloqueantes_detectados}/${r.bloqueantes_esperados} ataques bloqueados, ${r.ruido} ruido.`);
    console.log(`deteccion ${(r.deteccion * 100).toFixed(1)}% · precision ${(r.precision * 100).toFixed(1)}%`);
    for (const f of r.fallos) console.log(`FALLA ${f.id}: esperaba ${f.esperado}, dio ${f.obtenido} — ${f.porque}`);
    process.exit(r.fallos.length ? 1 : 0);
  }

  let texto = "";
  const archivo = arg("--file");
  if (archivo) {
    texto = readFileSync(archivo, "utf8");
  } else if (process.argv.includes("--stdin")) {
    texto = readFileSync(0, "utf8");
  } else if (arg("--text")) {
    texto = arg("--text") ?? "";
  }

  if (!texto) {
    console.error("octm-guard: falta --file <ruta> | --stdin | --text <cadena>");
    process.exit(2);
  }

  const r = guardar(texto, ".txt");
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.bloqueante ? 1 : 0);
}
