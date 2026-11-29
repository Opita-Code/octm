/**
 * octm-ascii.ts — la geometria del arte ASCII del README.
 *
 * QUE COMPRUEBA, en dos reglas:
 *
 *  R1  El arte vive dentro de un bloque de codigo. Una linea con glifos de dibujo fuera
 *      de un bloque se renderiza en un PARRAFO, con la fuente proporcional del texto:
 *      los espacios multiples no alinean nada y el dibujo se deshace. El texto puede
 *      ser perfecto y el README verse roto en pantalla. Asi estaba el arbol del repo:
 *      salia como parrafo y se veia desparramado en GitHub.
 *
 *  R2  Dentro del bloque, las columnas cuadran:
 *      - ARBOL: todas las lineas del mismo nivel empiezan su descripcion en la MISMA
 *        columna, y esa columna avanza 3 por nivel (la sangria de un nivel). Ademas,
 *        el prefijo de cada rama tiene que ser el de su padre mas el segmento que
 *        corresponde ("   " si el padre era el ultimo de su nivel, "│  " si no).
 *      - CAJA: todas las lineas del marco tienen que medir lo mismo.
 *
 * POR QUE vive en su propio modulo y no dentro del linter: tres cosas lo necesitan (el
 * generador, el linter y la suite) y si cada una tuviera su copia, el guard que protege
 * al generador seria una copia del generador. Ademas, el guard PARSEA el texto: si
 * compartiera la logica del generador, un error comun a los dos pasaria el guard.
 *
 * SIN DEPENDENCIAS, SIN RED.
 */

/** Los glifos que hacen que una linea sea arte. */
const ARTE = /[┌┐└┘├┤─│█▀▄]/;

/** Un segmento de prefijo del arbol: tres caracteres, "│  " o "   ". */
const SEGMENTO_OK = (s: string, i: number) => s.slice(i, i + 3) === "│  " || s.slice(i, i + 3) === "   ";

/** Una rama de ARBOL: el prefijo de segmentos y luego "├─ " o "└─ " con un ESPACIO.
 *  La caja del banner usa "├────┤": el guion en vez del espacio es lo que las
 *  distingue. Sin esta distincion, el banner se tomaria por un arbol y el guard
 *  reprobaria un arte que esta bien. */
const RAMA_ARBOL = /^(?:│  |   )*(?:├─ |└─ )/;

export type ProblemaAscii = { linea: number; regla: "R1" | "R2"; msg: string };

type Nodo = {
  linea: number;
  nivel: number;
  prefijo: string;
  ultimo: boolean;
  colDesc: number | null;
};

/** Parsea las lineas de un arbol y devuelve los nodos y los problemas. */
function revisarArbol(lineas: string[], ini: number): ProblemaAscii[] {
  const problemas: ProblemaAscii[] = [];
  const nodos: Nodo[] = [];

  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (l.trim() === "") continue;

    let p = 0;
    while (SEGMENTO_OK(l, p)) p += 3;
    const prefijo = l.slice(0, p);
    const resto = l.slice(p);
    if (!/^(├─ |└─ )/.test(resto)) {
      // la raiz del arbol ("octm/") no es una rama: se salta
      if (i === 0) continue;
      problemas.push({
        linea: ini + i + 1,
        regla: "R2",
        msg: `el arbol se desarmo: "${l.trim().slice(0, 40)}" no empieza por una rama (├─ o └─).`,
      });
      continue;
    }
    const ultimo = resto.startsWith("└");
    const trasRama = resto.slice(3);
    // El nombre va desde la rama hasta el primer espacio. Lo que hay entre el nombre y
    // la descripcion es la sangria (espacios). La columna de la descripcion es la del
    // primer caracter que no sea un espacio DESPUES del nombre.
    //
    // POR QUE se calcula asi y no con un "primer espacio": una linea SIN descripcion
    // (un directorio, por ejemplo) no tiene sangria, y el "primer espacio" caeria
    // dentro de la descripcion de otra linea. Con este calculo, una linea sin
    // descripcion deja colDesc en null a proposito, y toda linea CON descripcion
    // aporta su columna a la comprobacion del nivel.
    const corte = trasRama.search(/ /);
    let colDesc: number | null = null;
    if (corte !== -1) {
      let k = p + 3 + corte + 1;
      while (k < l.length && l[k] === " ") k++;
      if (k < l.length) colDesc = k;
    }
    nodos.push({ linea: ini + i + 1, nivel: prefijo.length / 3, prefijo, ultimo, colDesc });
  }

  // (1) el prefijo de cada rama tiene que ser el de su padre mas su segmento.
  const ultimoPorNivel = new Map<number, Nodo>();
  for (const n of nodos) {
    if (n.nivel === 0) {
      if (n.prefijo !== "") problemas.push({ linea: n.linea, regla: "R2", msg: "una rama de primer nivel tiene sangria." });
    } else {
      const padre = ultimoPorNivel.get(n.nivel - 1);
      if (!padre) {
        problemas.push({ linea: n.linea, regla: "R2", msg: `una rama de nivel ${n.nivel} no tiene padre: el arbol esta descolgado.` });
      } else {
        const esperado = padre.prefijo + (padre.ultimo ? "   " : "│  ");
        if (n.prefijo !== esperado) {
          problemas.push({
            linea: n.linea,
            regla: "R2",
            msg: `la sangria no cuadra con su padre: se esperaba "${esperado}" y hay "${n.prefijo}".`,
          });
        }
      }
    }
    ultimoPorNivel.set(n.nivel, n);
  }

  // (2) la descripcion empieza en la misma columna dentro de cada nivel, y esa columna
  //     avanza 3 por nivel.
  //
  //     Solo participan las lineas CON descripcion (las de directorio no la tienen, y su
  //     colDesc es null a proposito). Si un nivel tiene descripciones en columnas
  //     distintas, el arbol esta descuadrado; y si el avance entre niveles no es de 3
  //     columnas, la sangria del arbol no es la de un nivel.
  const porNivel = new Map<number, number[]>();
  for (const n of nodos) {
    if (n.colDesc === null) continue;
    const v = porNivel.get(n.nivel) ?? [];
    v.push(n.colDesc);
    porNivel.set(n.nivel, v);
  }
  // Un arbol sin descripciones no es un defecto: no hay columnas que comprobar.
  for (const [nivel, cols] of porNivel) {
    const unicas = [...new Set(cols)];
    if (unicas.length > 1) {
      const n = nodos.find((x) => x.nivel === nivel && x.colDesc === unicas[1]);
      problemas.push({
        linea: n?.linea ?? 0,
        regla: "R2",
        msg: `las descripciones del nivel ${nivel} no empiezan en la misma columna: ${unicas.join(" y ")}.`,
      });
    }
  }
  const niveles = [...porNivel.keys()].sort((a, b) => a - b);
  for (let i = 1; i < niveles.length; i++) {
    const a = niveles[i - 1];
    const b = niveles[i];
    const ca = porNivel.get(a)![0];
    const cb = porNivel.get(b)![0];
    const salto = (cb - ca) / (b - a);
    if (salto !== 3) {
      problemas.push({
        linea: 0,
        regla: "R2",
        msg: `la columna de las descripciones avanza ${salto} por nivel y tiene que avanzar 3 (la sangria de un nivel).`,
      });
    }
  }

  return problemas;
}

/** Un bloque con marco de caja: todas sus lineas tienen que medir lo mismo. */
function revisarCaja(lineas: string[], ini: number): ProblemaAscii[] {
  const problemas: ProblemaAscii[] = [];
  const esMarco = (l: string) => /^[┌┐├┤└┘─]+$/.test(l);
  const esCaja = (l: string) => !esMarco(l) && /^[│┌├└]/.test(l) && /[│┐┤┘]$/.test(l);
  const marcos = lineas.filter(esMarco);
  if (!marcos.length) return problemas;
  const ancho = [...marcos[0]].length;
  const malas = lineas.map((l, i) => ({ l, i })).filter((x) => (esMarco(x.l) || esCaja(x.l)) && [...x.l].length !== ancho);
  for (const m of malas) {
    problemas.push({
      linea: ini + m.i + 1,
      regla: "R2",
      msg: `una linea del marco mide ${[...m.l].length} y el marco mide ${ancho}: el marco quedaria torcido.`,
    });
  }
  return problemas;
}

/**
 * Revisa un markdown completo.
 *
 * Devuelve la lista de problemas. Una lista vacia significa que el arte es correcto:
 * vive en bloques de codigo y sus columnas cuadran.
 */
export function revisarAscii(markdown: string): ProblemaAscii[] {
  const problemas: ProblemaAscii[] = [];
  const lineas = markdown.split("\n");
  let dentro = false;
  let bloqueIni = 0;
  let bloque: string[] = [];

  const cerrar = () => {
    if (!bloque.length) return;
    if (bloque.some((l) => RAMA_ARBOL.test(l))) problemas.push(...revisarArbol(bloque, bloqueIni));
    else if (bloque.some((l) => /[┌┐┤┘]/.test(l))) problemas.push(...revisarCaja(bloque, bloqueIni));
    bloque = [];
  };

  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (/^```/.test(l)) {
      if (dentro) {
        cerrar();
        dentro = false;
      } else {
        dentro = true;
        bloqueIni = i + 1;
      }
      continue;
    }
    if (dentro) {
      bloque.push(l);
      continue;
    }
    // R1: arte fuera de un bloque de codigo.
    if (ARTE.test(l) && l.trim() !== "") {
      problemas.push({
        linea: i + 1,
        regla: "R1",
        msg: `el arte ASCII esta fuera de un bloque de codigo: "${l.trim().slice(0, 40)}". En markdown se renderiza en un parrafo, con fuente proporcional, y los espacios no alinean nada.`,
      });
    }
  }
  if (dentro) cerrar();
  return problemas;
}
