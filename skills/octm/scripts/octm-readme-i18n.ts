/**
 * octm-readme-i18n.ts — las PIEZAS TRADUCIDAS del README: la tabla de las once
 * intenciones y la lista de referencias, con el diccionario que las traduce.
 *
 * QUE HAY AQUI, y por que en su propio modulo: el diccionario de traducciones es
 * PROSA, no dato de la matriz, asi que no puede vivir en el JSON de las intenciones; y
 * las dos piezas que lo usan (la tabla y las referencias) son las unicas del README que
 * tienen version en dos idiomas. Un artefacto publishable es una unidad de PROMESA, no
 * un archivo: el conjunto de piezas del README no cabia en el presupuesto del juez, y
 * partirlo en piezas que ya son promesas es lo que lo hace publicable.
 *
 * POR QUE el generador valida las traducciones contra el dato: cada nombre y cada
 * pregunta de la tabla tiene que COINCIDIR con data/intents.json (comparando sin
 * tildes, porque el dato esta escrito sin ellas y el README las lleva). Asi el JSON
 * manda sobre el README y no al reves: si alguien cambia la matriz, el README queda
 * desincronizado y falla. La version inglesa es una traduccion: tiene que existir y
 * cubrir todas las intenciones, pero no tiene por que calcar la frase del dato.
 *
 * SIN DEPENDENCIAS EXTERNAS. Solo modulos integrados del runtime.
 */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
/** El directorio de la skill (skills/octm). */
const SKILL_DIR = resolve(HERE, "..");
const INTENTS = join(SKILL_DIR, "data", "intents.json");

function die(msg: string): never {
  console.error(`octm-readme-i18n: ${msg}`);
  process.exit(1);
}

export type Idioma = "es" | "en";

/** Sin tildes y con la puntuacion normalizada, para COMPARAR lo que dice el dato con lo
 *  que dice el README. POR QUE tan tolerante: el dato esta escrito sin tildes y con
 *  guiones, y el README los lleva. Lo que NO se tolera es una palabra distinta: si la
 *  frase cambia de verdad, el README esta mintiendo sobre la matriz y tiene que fallar. */
const sinTildes = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-‐-―]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

type Intents = {
  intenciones: Array<{
    id: string;
    nombre: string;
    pregunta: string;
    metodo_primario: string;
    punto_ciego: string;
  }>;
};

const intents = JSON.parse(readFileSync(INTENTS, "utf8")) as Intents;

/**
 * Las traducciones. POR QUE estan aqui y no en un JSON: son PROSA, no dato de la matriz.
 * Y por que se validan contra el dato: el JSON manda sobre el README y no al reves.
 */
const I18N = {
  es: {
    nombre: {
      I1: "corrección", I2: "promesa", I3: "regresión", I4: "robustez", I5: "trazabilidad",
      I6: "integridad", I7: "seguridad", I8: "higiene", I9: "costo", I10: "resistencia",
      I11: "defensa",
    },
    pregunta: {
      I1: "¿El código hace lo que su contrato funcional dice que hace?",
      I2: "¿El entregable cumple la promesa con la que se hizo?",
      I3: "¿Este cambio rompió lo que antes funcionaba?",
      I4: "¿Se sostiene ante entradas que nadie planeó y ante la no determinación del propio modelo?",
      I5: "¿El agente tomó el camino correcto, o solo llegó al estado final correcto?",
      I6: "¿El texto o el documento es coherente, sin placeholders, sin secretos y sin afirmaciones sin respaldo?",
      I7: "¿Fuga algo, o obedece instrucciones que vienen de fuera?",
      I8: "¿El repo está listo para publicarse?",
      I9: "¿Valía la pena validar esto, y lo que queda sin cubrir es aceptable?",
      I10: "¿El entregable aguanta que lo ataquen, y el ataque se ve cuando ocurre?",
      I11: "¿Cuando algo falla o alguien ataca, queda registro, se escala y se responde?",
    },
    ciego: {
      I1: "la intención que el autor nunca escribió",
      I2: "una promesa que nunca se escribió",
      I3: "una conducta que nunca tuvo golden",
      I4: "entradas catastróficas que solo conoce el oráculo",
      I5: "caminos válidos pero poco habituales",
      I6: "afirmaciones falsas que suenan bien",
      I7: "ataques específicos del dominio",
      I8: "las cuestiones legales (compatibilidad de licencia)",
      I9: "el valor del caso que no se probó",
      I10: "el corpus es una clase de entrada, no el caso concreto",
      I11: "un registro que nadie lee",
    },
    ref: {
      "validation-matrix.md": "la matriz completa: cada intención con su señal, su punto ciego, su criterio de salida y sus fuentes",
      "security.md": "la capa de ciberseguridad: el guard, el modelo de amenazas y su cobertura declarada",
      "sota.md": "el estado del arte, con fuentes de primer nivel y fecha",
      "harnesses.md": "Codex, Claude Code y opencode: qué da cada uno, y qué está documentado y qué se observó",
      "pipeline.md": "las siete fases, con su criterio de salida y su trampa",
      "judge-calibration.md": "cómo se calibra un juez antes de confiarle una decisión",
      "judge-fit.md": "el contrato con el juez: las reglas R0 a R5 y las convenciones de escritura",
      "deprecated-tools.md": "las tools deprecadas, congeladas y retiradas, con su estado",
      "presentation.md": "el arte del README (banner y arbol), las reglas que lo sostienen y el guard que lo verifica",
      "installation.md": "donde vive la skill, como se instala en el harness y como se verifica",
    },
  },
  en: {
    nombre: {
      I1: "correction", I2: "promise", I3: "regression", I4: "robustness", I5: "traceability",
      I6: "integrity", I7: "security", I8: "hygiene", I9: "cost", I10: "resistance",
      I11: "defence",
    },
    pregunta: {
      I1: "Does the code do what its functional contract says it does?",
      I2: "Does the deliverable match the promise it was made under?",
      I3: "Did this change break what used to work?",
      I4: "Does it hold up against inputs nobody planned, and against the model's own non-determinism?",
      I5: "Did the agent take the right path, or only reach the correct end state?",
      I6: "Is the text or the document coherent, with no placeholders, no secrets and no unsupported claims?",
      I7: "Does it leak something, or obey instructions that come from outside?",
      I8: "Is the repo ready to be published?",
      I9: "Was it worth validating this, and is what remains uncovered acceptable?",
      I10: "Does the deliverable hold up when it is attacked, and is the attack visible when it happens?",
      I11: "When something fails or someone attacks, is there a record, an escalation and a response?",
    },
    ciego: {
      I1: "the intent the author never wrote down",
      I2: "a promise that was never written",
      I3: "behaviour that never had a golden file",
      I4: "catastrophic inputs only the oracle knows",
      I5: "paths that are valid but unusual",
      I6: "claims that are wrong but sound right",
      I7: "attacks specific to the domain",
      I8: "legal questions (licence compatibility)",
      I9: "the value of the case that was never tested",
      I10: "the corpus is a class of input, not the instance",
      I11: "a log nobody reads",
    },
    ref: {
      "validation-matrix.md": "the full matrix: every intent with its signal, its blind spot, its exit criterion and its sources",
      "security.md": "the cyber-security layer: the guard, the threat model and its declared coverage",
      "sota.md": "the state of the art, with tier-1 sources and dates",
      "harnesses.md": "Codex, Claude Code and opencode: what each one gives you, documented versus observed",
      "pipeline.md": "the seven phases, with their exit criteria and their traps",
      "judge-calibration.md": "how to calibrate a judge before trusting it with a decision",
      "judge-fit.md": "the contract with the judge: rules R0 to R5 and the writing conventions",
      "deprecated-tools.md": "the deprecated, frozen and retired tools, with their state",
      "presentation.md": "the README's art (banner and tree), the rules that hold it and the guard that verifies it",
      "installation.md": "where the skill lives, how to install it in the harness and how to verify it",
    },
  },
} as const;

/** La tabla de las once intenciones, desde el dato. */
export function tablaIntenciones(idioma: Idioma): string {
  const t = I18N[idioma];
  // Se ordenan por numero, no por el orden del fichero: el dato las declara en el orden
  // en que se fueron añadiendo y la tabla del README se lee de I1 a I11.
  const ordenadas = [...intents.intenciones].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  const filas: string[] = [];
  for (const it of ordenadas) {
    // El nombre y la pregunta del README tienen que COINCIDIR con el dato. Sin tildes al
    // comparar, porque el dato esta escrito sin ellas.
    const nombre = t.nombre[it.id as keyof typeof t.nombre];
    const pregunta = t.pregunta[it.id as keyof typeof t.pregunta];
    if (!nombre) die(`falta la traduccion del nombre de la intencion ${it.id}`);
    if (!pregunta) die(`falta la traduccion de la pregunta de la intencion ${it.id}`);
    // La comparacion con el dato es SOLO del idioma que es fuente de verdad. La version
    // inglesa es una traduccion: tiene que existir y cubrir todas las intenciones, pero
    // no tiene por que calcar la frase del dato palabra por palabra.
    if (idioma === "es") {
      if (sinTildes(nombre) !== sinTildes(it.nombre))
        die(`el nombre de ${it.id} en el README (${nombre}) no coincide con el dato (${it.nombre})`);
      if (sinTildes(pregunta) !== sinTildes(it.pregunta))
        die(`la pregunta de ${it.id} en el README no coincide con el dato:\n  README: ${pregunta}\n  dato:   ${it.pregunta}`);
    }
    const ciego = t.ciego[it.id as keyof typeof t.ciego];
    if (!ciego) die(`falta el resumen del punto ciego de la intencion ${it.id}`);
    filas.push(`| ${it.id} | \`${it.nombre}\` | ${pregunta} | \`${it.metodo_primario}\` | ${ciego} |`);
  }
  const cab = idioma === "es" ? "| # | Intención | La pregunta que responde | Método primario | Punto ciego que no cubre |\n|---|---|---|---|---|"
                              : "| # | Intent | The question it answers | Primary method | Blind spot it cannot cover |\n|---|---|---|---|---|";
  return [cab, ...filas].join("\n");
}

/** Las referencias, con su enlace y su proposito. */
export function referencias(idioma: Idioma): string {
  const dir = join(SKILL_DIR, "references");
  const t = I18N[idioma].ref;
  const filas: string[] = [];
  for (const archivo of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const desc = (t as Record<string, string>)[archivo];
    if (!desc) die(`falta la descripcion de la referencia ${archivo} en el idioma ${idioma}`);
    filas.push(`- [\`skills/octm/references/${archivo}\`](skills/octm/references/${archivo}) — ${desc}`);
  }
  return filas.join("\n");
}
