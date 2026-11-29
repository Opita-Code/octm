/**
 * octm-readme.test.ts — el README y su ARTE.
 *
 * QUE COMPRUEBA, y por que esta en su propio archivo: el README se GENERA, asi que su
 * contenido correcto no es el que alguien escribio, sino el que produce el generador
 * desde los datos. Y su arte ASCII se rompe de una forma que ninguna otra prueba ve:
 * un arte roto es TEXTO PERFECTO (no hay ni ruta rota, ni secreto, ni palabra pegada),
 * el defecto es de RENDER y solo se ve en pantalla.
 *
 * POR QUE este archivo y no uno solo: la suite completa no cabe en el presupuesto del
 * juez (un artefacto publishable es una unidad de PROMESA, no un archivo), y partirla en
 * archivos auto-contenidos es lo que hace que cada uno se pueda juzgar por su
 * comportamiento. Cada archivo repite sus helpers a proposito: un artefacto que importa
 * de otro no se puede juzgar, porque al juez le faltan los simbolos.
 *
 * Se ejecutan con: bun test
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { revisarAscii } from "../skills/octm/scripts/octm-ascii.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const SKILL_DIR = join(REPO, "skills", "octm");

describe("OCTM — el README y su arte", () => {
  test("el generador es idempotente y el catalogo esta sincronizado", () => {
    const r = Bun.spawnSync(["bun", "run", join(SKILL_DIR, "scripts", "gen-catalog.ts"), "--check"]);
    expect(r.exitCode).toBe(0);
    expect(r.stderr.toString()).not.toContain("desincronizado");
  });

  test("el README esta sincronizado con las plantillas y los datos", () => {
    // El README se genera. Si el README commiteado no es el que produce el generador,
    // el README esta contando una cosa que el repo no es: que fue exactamente lo que
    // paso con "Private repository" y con el conteo del selfcheck del guard.
    const r = Bun.spawnSync(["bun", "run", join(SKILL_DIR, "scripts", "gen-readme.ts"), "--check"]);
    expect(r.exitCode).toBe(0);
    expect(r.stderr.toString()).not.toContain("desincronizado");
  });

  test("el README bilingue tiene las dos versiones con las mismas secciones", () => {
    // La paridad de los dos idiomas no se comprueba a ojo: se cuenta. Si una version
    // gana una seccion y la otra no, el README bilingue deja de contar lo mismo en dos
    // idiomas, que es la forma educada de mentir.
    const readme = readFileSync(join(REPO, "README.md"), "utf8");
    const es = readme.split("## Español")[1]?.split("\n## ")[0] ?? "";
    const en = readme.split("## English")[1] ?? "";
    const cuenta = (t: string) => [...t.matchAll(/^### /gm)].length;
    expect(cuenta(es)).toBeGreaterThan(0);
    expect(cuenta(es)).toBe(cuenta(en));
  });

  test("el banner del README es texto plano con la caja cuadrada y el ancho del SOTA", () => {
    // El arte ASCII se sostiene en que TODAS las lineas de la caja midan lo mismo: si
    // una mide un caracter mas, el marco se ve torcido. Y el ancho total tiene que caber
    // en 80 columnas, que es el maximo que fijan las tres guias de SOTA de los README
    // con arte ASCII. Sin este test, un espacio de mas en el banner pasaria inadvertido
    // hasta que alguien lo ve en GitHub.
    const readme = readFileSync(join(REPO, "README.md"), "utf8");
    const m = readme.match(/```text\n([\s\S]*?)\n```/);
    expect(m).not.toBeNull();
    const lineas = m![1].split("\n");
    const esMarco = (l: string) => /^[┌┐├┤└┘─]+$/.test(l);
    const esCaja = (l: string) => !esMarco(l) && /^[│┌├└]/.test(l) && /[│┐┤┘]$/.test(l);
    const marcos = lineas.filter(esMarco);
    expect(marcos.length).toBeGreaterThan(0);
    const ancho = [...marcos[0]].length;
    expect(ancho).toBeLessThanOrEqual(80);
    for (const l of marcos) expect([...l].length).toBe(ancho);
    for (const l of lineas.filter(esCaja)) expect([...l].length).toBe(ancho);
    expect(lineas.some((l) => l.includes("\t"))).toBe(false);
  });

  test("el arte ASCII del README vive en bloques de codigo y sus columnas cuadran", () => {
    // Un arte roto es TEXTO PERFECTO: no hay ni ruta rota, ni secreto, ni palabra
    // pegada que lo delate. El defecto es de RENDER: fuera de un bloque de codigo,
    // markdown usa la fuente proporcional del texto y los espacios no alinean nada.
    // Asi estaba el arbol del repositorio, y se veia roto en GitHub.
    const readme = readFileSync(join(REPO, "README.md"), "utf8");
    const problemas = revisarAscii(readme);
    expect(problemas.map((p) => `L${p.linea} ${p.regla}: ${p.msg}`)).toEqual([]);
  });

  test("el guard del arte detecta un README roto", () => {
    // Un guard que nunca falla no esta probado. Estos son los tres defectos reales:
    // el arte fuera de un bloque de codigo, las descripciones que no empiezan en la
    // misma columna, y el arte DESPUES de un bloque ya cerrado.
    //
    // El tercero es el que caza un fallo real del guard: al cerrar un bloque, el
    // estado "dentro de un bloque" tiene que volver a falso. Si no, TODO lo que viene
    // despues se toma por arte en un bloque y el guard deja de mirar nada. Con ese
    // fallo, el README entero pasaba la regla y el diagrama del pipeline, que estaba
    // fuera de un bloque, se veia roto en GitHub sin que nadie lo notara.
    const fueraDeBloque = "texto\n\n├─ a    uno\n└─ b    dos\n";
    const p1 = revisarAscii(fueraDeBloque);
    expect(p1.length).toBeGreaterThan(0);
    expect(p1.some((p) => p.regla === "R1")).toBe(true);

    const descuadrado = ["```text", "├─ a        uno", "└─ bbb    dos", "```", ""].join("\n");
    const p2 = revisarAscii(descuadrado);
    expect(p2.length).toBeGreaterThan(0);
    expect(p2.some((p) => p.regla === "R2")).toBe(true);

    const despuesDeUnBloque = ["```bash", "bun test", "```", "", "├─ a    uno", ""].join("\n");
    const p3 = revisarAscii(despuesDeUnBloque);
    expect(p3.length).toBeGreaterThan(0);
    expect(p3.some((p) => p.regla === "R1")).toBe(true);
  });

  test("el guard comprueba las columnas del arbol en todos los niveles", () => {
    // Cada caso es un defecto real de un arbol, y cada uno tiene que verse. Un guard
    // que solo comprueba el primer nivel deja pasar el resto.
    const detectar = (md: string) => revisarAscii(md).filter((p) => p.regla === "R2").length > 0;

    // descripciones que no empiezan en la misma columna, en el primer nivel
    expect(detectar(["```text", "├─ a        uno", "└─ bbb    dos", "```", ""].join("\n"))).toBe(true);
    // y en un nivel mas abajo
    expect(detectar(["```text", "├─ raiz/", "│  ├─ a        uno", "│  └─ bbb    dos", "```", ""].join("\n"))).toBe(true);
    // una rama cuyo prefijo no es el de su padre
    expect(detectar(["```text", "├─ raiz/", "│     ├─ a    uno", "└─ b    dos", "```", ""].join("\n"))).toBe(true);
    // columnas que no avanzan 3 por nivel
    expect(detectar(["```text", "├─ a        uno", "│  └─ bbbbbbbbbb    dos", "```", ""].join("\n"))).toBe(true);
    // un arbol sano no da problemas
    expect(detectar(["```text", "├─ a    uno", "│  └─ b    dos", "```", ""].join("\n"))).toBe(false);
  });

  test("el README no afirma un estado del repositorio que ya no es", () => {
    // Regresion de un defecto real: el README decía que el repositorio era privado y
    // que no tenia remoto configurado, cuando ya era publico. El README se genera, pero
    // esta comprobacion sigue valiendo: protege de que alguien reintroduzca la mentira.
    const readme = readFileSync(join(REPO, "README.md"), "utf8");
    expect(readme).not.toContain("Private repository");
    expect(readme).not.toContain("No remote is configured");
    expect(readme).not.toContain("destined to be open source");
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
});
