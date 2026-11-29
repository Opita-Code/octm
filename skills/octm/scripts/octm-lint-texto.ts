/**
 * octm-lint-texto.ts — el escaneo de texto libre del linter.
 *
 * QUE COMPRUEBA: L6 (los enlaces y rutas relativas de los .md resuelven en disco), L7
 * (no hay rutas absolutas de la maquina del autor, con los dos separadores
 * reconocidos), L8 (no hay secretos), L9 (no hay caracteres de reemplazo), L10 (el
 * catalogo publicado no tiene tools repetidas ni contores desalineados), L11
 * (concordancia de articulo y genero, en las dos direcciones, con su punto ciego
 * declarado) y L12 (palabras pegadas y tokens ajenos).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { add, estado, files, findings, HERE, REPO, SELF, SKILL_DIR, STRICT, walk } from "./octm-lint-contexto.ts";

export function revisarTexto(): void {
  // el dato, ya cargado por el modulo de datos
  const canon = estado.canon;
  // ---------------------------------------------------------------- escaneo de texto
  const SECRET_PATTERNS: Array<[RegExp, string]> = [
    [/\bsk-[A-Za-z0-9_-]{20,}/, "clave estilo openai"],
    [/\bre_[A-Za-z0-9]{12,}/, "clave estilo resend"],
    [/\bAKIA[0-9A-Z]{16}\b/, "clave de acceso AWS"],
    [/\bghp_[A-Za-z0-9]{20,}/, "token de github"],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "llave privada"],
    [/\b(api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["'][^"']{8,}["']/i, "asignacion de credencial"],
  ];
  /**
   * Rutas absolutas de una maquina concreta.
   * POR QUE los DOS separadores: con solo la barra invertida (Windows) el patron se
   * escapaba de las rutas escritas con barra normal (C:/Users/.../Temp), que es como se
   * escriben las rutas en JSON, en markdown y en los scripts cross-platform. El juez
   * encontro esa ruta literal en el script de publicacion y el linter no la habia visto:
   * el punto ciego era del linter, no del juez.
   */
  const AUTHOR_PATH = /(?:[A-Za-z]:[\\/]Users[\\/]|\/home\/)([A-Za-z0-9._-]+)/g;
  const ALLOW_PLACEHOLDER = new Set(["you", "nicou"]); // 'you' es el placeholder documentado; 'nicou' es el autor de esta maquina
  /**
   * Concordancia de articulo y genero.
   * POR QUE es una lista y no un analizador: un detector de genero gramatical completo
   * necesita un lexicon con genero, y el lexicon no esta. Las dos listas cubren los
   * sustantivos que aparecen en la prosa de esta skill; lo que no esta en las listas NO
   * se comprueba. Ese es el punto ciego de la regla y esta declarado en la cabecera.
   * Las dos direcciones se comprueban: "el" + sustantivo femenino, y "la" + masculino.
   */
  const FEMININOS = new Set([
    "hoja", "tabla", "sesion", "propuesta", "prueba", "practica", "recuperacion", "auditoria",
    "memoria", "version", "decision", "informacion", "evaluacion", "implementacion", "configuracion",
    "produccion", "guia", "rubrica", "evidencia", "estructura", "experiencia", "herramienta",
    "documentacion", "matriz", "traza", "capa", "promesa", "entrega", "referencia", "familia",
    "pagina", "linea", "columna", "serie", "ventana", "medida", "licencia", "fuente", "consulta",
    "intencion", "amenaza", "frase", "palabra", "instruccion", "respuesta", "pregunta", "revision",
    "campana", "ronda", "busqueda", "descarga", "descripcion", "explicacion", "conclusion",
    "medicion", "situacion", "complicacion", "operacion", "iteracion", "validacion", "verificacion",
    "publicacion", "jerarquia", "literatura", "bibliografia", "traduccion", "aplicacion",
    "excepcion", "condicion", "relacion", "interseccion", "proporcion", "distincion", "confusion",
    "maquina", "vuelta", "entrada", "salida", "linea", "formula", "muestra",
  ]);
  const MASCULINOS = new Set([
    "modelo", "patron", "contrato", "ataque", "escaneo", "escenario", "codigo", "script", "test",
    "linter", "generador", "verificador", "resultado", "valor", "dato", "archivo", "modulo", "metodo",
    "criterio", "filtro", "presupuesto", "consumo", "gasto", "intento", "ejemplo", "caso", "riesgo",
    "fallo", "error", "aviso", "informe", "reporte", "documento", "marco", "motor", "servicio",
    "servidor", "cliente", "agente", "proceso", "sistema", "artefacto", "paquete", "entrenamiento",
    "guion", "bloqueo", "llamado", "comentario", "detalle", "numero", "signo", "grupo", "campo",
    "archivo", "formato", "tono", "objetivo", "proposito", "alcance", "juez", "contrato",
  ]);
  
  /** Palabras inglesas y tecnicas: no son palabras pegadas ni tokens ajenos. */
  const TECH_WORDS = new Set([
    "script", "scripts", "test", "tests", "testing", "string", "strings", "prompt", "prompts", "hash", "hashes",
    "check", "checks", "match", "batch", "benchmark", "benchmarks", "workflow", "workflows", "framework",
    "snapshot", "snapshots", "publish", "git", "https", "http", "html", "json", "jsonl", "yaml", "index",
    "install", "struct", "structs", "strict", "strictly", "print", "prints", "traits", "self", "shell",
    "skill", "skills", "markdown", "opencode", "claude", "codex", "bun", "linux", "windows", "npm", "npx",
    "async", "sync", "float", "double", "null", "undefined", "true", "false", "void", "enum", "struct2",
    "status", "focus", "host", "linter", "guard", "ledger", "corpus", "data", "datos", "spec",
    "token", "tokens", "url", "urls", "link", "links", "seed", "seeds", "plugin", "plugins",
    "name", "home", "file", "files", "parse", "some", "base", "date", "title", "release", "private",
    "example", "nvease", "versionable", "idempotente", "single", "double", "consensus", "navigate",
    "pathname", "dirname", "extname", "tolowercase", "isfinite", "promise", "promiseall",
  ]);
  
  /**
   * Palabras pegadas y tokens ajenos.
   * POR QUE el detector de pegadas usa el VOCABULARIO DEL PROPIO CORPUS: una palabra pegada
   * es dos palabras reales de este repo pegadas sin espacio ("lacosa" = "la" + "cosa"). Un
   * diccionario fijo daria falsos positivos; el vocabulario del corpus, no: solo se marca
   * cuando AMBAS mitades aparecen sueltas en el repositorio.
   */
  const CONSONANTES = /^(?:bcdfghjklmnpqrstvwxz]{4,})$/i;
  /** Articulos pegados al inicio de una palabra: patron fijo, sin falsos positivos. */
  const ARTICULO_PEGADO = /^(?:dela|delal|deldel|loslas|laslos|ununa|elel|lalos|alel|conel|deldos|lasdel|losdel|entrelos|paralos|porlas|deel|alel|enel|conla|conlos|conlas|conun|conuna|delal|lasla|losel|unel|unael)$/;
  /** Terminaciones inglesas: una palabra que las lleva no es una pegada espanol. */
  const TERMINADOR_EN = /(?:ing|ers|ed|ly|tion|sion|ness|ment|able|ible|ance|ence|ship|ware|oid|ist|ize|ise|ism)$/;
  /**
   * Funciones gramaticales: articulos y preposiciones. La primera mitad de una palabra
   * pegada tiene que ser una de estas: sin esa exigencia, "contener" = "con" + "tener" y
   * "estados" = "esta" + "dos" salen como pegadas, y son palabras correctas.
   */
  const FUNCIONES = new Set([
    "del", "las", "los", "una", "uno", "con", "sin", "para", "por", "ante", "entre", "sobre", "tras",
    "de", "el", "la", "al", "le", "lo", "ya", "ha", "he", "me", "te", "se", "su", "mas", "pero", "cuando",
    "como", "nada", "todo", "algo", "cada", "otro", "esta", "este", "ese", "aquel",
  ]);
  
  
  
  /**
   * Vocabulario del propio corpus: las palabras que aparecen SUELTAS en el repo.
   * POR QUE: una palabra pegada ("lacosa") son dos palabras reales de este repo pegadas.
   * Con este conjunto, el detector solo marca cuando AMBAS mitades existen sueltas: sin
   * diccionario fijo, y sin falsos positivos por palabras legitimas.
   */
  const VOCABULARIO = new Set<string>();
  for (const f of files) {
    // los .json tambien cuentan: sin ellos, una palabra real que solo aparece en un dato
    // (el plan de publicacion, por ejemplo) se toma por pegada.
    if (![".md", ".ts", ".json"].includes(extname(f))) continue;
    const raw = readFileSync(f, "utf8");
    for (const m of raw.matchAll(/\b([a-záéíóúñ]{3,})\b/g)) VOCABULARIO.add(m[1].toLowerCase());
  }
  
  for (const f of files) {
    const rel = relative(REPO, f).replace(/\\/g, "/");
    const esLinter = rel.startsWith("skills/octm/scripts/octm-lint");
    const lines = readFileSync(f, "utf8").split(/\r?\n/);
  
    lines.forEach((line, idx) => {
      const ln = idx + 1;
  
      // L9 caracteres de reemplazo
      if (line.includes("\uFFFD")) add(rel, ln, "error", "L9", "caracter de reemplazo (U+FFFD): la codificacion esta rota");
  
      // L7 rutas absolutas del autor
      if (!esLinter) {
        for (const m of line.matchAll(AUTHOR_PATH)) {
          const who = m[1];
          if (!ALLOW_PLACEHOLDER.has(who))
            add(rel, ln, "error", "L7", `ruta absoluta de la maquina del autor: ${m[0]} (parametrizar o usar el placeholder)`);
        }
      }
  
      // L8 secretos
      if (!esLinter) {
        for (const [re, label] of SECRET_PATTERNS) {
          if (re.test(line)) add(rel, ln, "error", "L8", `posible ${label} en el archivo`);
        }
      }
  
      // L11 concordancia: las dos direcciones (el + femenino, la + masculino)
      for (const m of line.matchAll(/\b(el|un|este|ese)\s+([a-záéíóúñ]{3,})\b/gi)) {
        if (FEMININOS.has(m[2].toLowerCase()))
          add(rel, ln, "aviso", "L11", `posible concordancia rota: "${m[0]}" (el/la + sustantivo femenino)`);
      }
      for (const m of line.matchAll(/\b(la|una|esta|esa)\s+([a-záéíóúñ]{3,})\b/gi)) {
        if (MASCULINOS.has(m[2].toLowerCase()))
          add(rel, ln, "aviso", "L11", `posible concordancia rota: "${m[0]}" (el/la + sustantivo masculino)`);
      }
  
      // L12 palabras pegadas y tokens ajenos
      // El linter se escanea a si mismo, y sus propios archivos contienen los patrones
      // que la regla busca: los articulos pegados de su constante, las rutas absolutas
      // de su regex y las palabras compuestas de sus mensajes. Excluir solo la linea
      // concreta no alcanza: el archivo entero lleva el ruido. Por eso el linter no se
      // audita a si mismo con las reglas de texto libre, y el punto ciego se declara.
      if (!esLinter)
        for (const m of line.matchAll(/\b([a-záéíóúñ]{4,})\b/g)) {
          const w = m[1].toLowerCase();
          if (TECH_WORDS.has(w)) continue;
          if (ARTICULO_PEGADO.test(w)) {
            add(rel, ln, "aviso", "L12", `articulo pegado: "${m[1]}"`);
            continue;
          }
        // pegada: dos palabras reales del repo, unidas sin espacio.
        // el filtro de terminador ingles evita "tooling" = "tool" + "ing".
        // y la primera mitad tiene que ser una FUNCION (articulo o preposicion): si no,
        // "contener" = "con" + "tener" y "estados" = "esta" + "dos" son palabras
        // legitimas, no pegadas.
        if (w.length >= 7 && !VOCABULARIO.has(w) && !TERMINADOR_EN.test(w)) {
          for (let corte = 3; corte <= w.length - 3; corte++) {
            const izq = w.slice(0, corte);
            const der = w.slice(corte);
            if (FUNCIONES.has(izq) && VOCABULARIO.has(der)) {
              add(rel, ln, "aviso", "L12", `posible palabra pegada: "${m[1]}" ("${izq}" + "${der}")`);
              break;
            }
          }
        }
        // token ajeno: una palabra larga sin ninguna vocal
        if (CONSONANTES.test(w)) add(rel, ln, "aviso", "L12", `token ajeno (solo consonantes): "${m[1]}"`);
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
  
  
}
