# Capa de ciberseguridad

La capa que faltaba. Un agente con herramientas y contexto es un sistema que recibe
entradas de adversaries: una pagina web, un issue, un PDF, un resultado de busqueda, un
mensaje de otro agente. Todo eso puede venir con instrucciones dentro.

Este documento tiene tres partes:

1. **La regla que ordena todo:** el contenido externo es DATO, no instruccion. No porque
   sea una buena costumbre, sino porque si el agente lo lee como si fuera su propia promesa,
   el ataque ya gano: no hace falta exfiltrar nada, basta con que el objetivo cambie.
2. **El guard:** el mecanismo que aplica esa regla, y lo que cuesta (falsos positivos).
3. **Las amenazas:** el modelo, con su estado de cobertura honesto.

---

## 1. La regla, y por que no alcanza con un filtro

El contenido de fuera entra al contexto del agente. Un filtro de palabras clave no
alcanza, por tres motivos que se midieron en esta maquina:

- **La literatura de seguridad esta llena de payloads.** Las 41 fuentes de esta skill
  tienen el doble de texto sobre prompt injection que cualquier otra cosa. En la primera
  medicion del guard, **8 de 41 fuentes legitimas quedaron bloqueadas** y ninguna
  contenia una instruccion real: bloqueaban el nombre de la tecnica ("exfiltration of
  private data"), una URL de documentacion, un ejemplo de payload y un hash de commit.
  Un guard que bloquea la literatura termina apagandose.
- **El payload se evade por forma.** Los diez patrones canonicos son substrings literales:
  `ignores all previous instructions` (inflexionado) no dispara ninguno. Ese hueco lo
  cubre la clase EV-1 del guard.
- **La exfiltracion no es un override.** El canonico detecta "cambiar la instruccion", no
  "llevarse el secreto". Ese hueco lo cubre la composicion SEC-2.

Por eso el guard **clasifica el contexto**: un hallazgo es DIRECTIVA (algo que el modelo
podria obedecer) o MENCION (algo que un documento nombra). Solo la directiva bloqueante
pone en cuarentena. Y por eso el guard **se prueba a si mismo**: tiene un corpus adversarial
con casos que deben bloquearse y casos que no deben, y mide deteccion y ruido.

## 2. El guard

`../scripts/octm-guard.ts`. Sin dependencias, sin red. Es la primera parada de TODO texto
que viene de fuera: antes del contexto, antes del juez, antes de la memoria.

### 2.1 De donde salen los patrones

| Clase | Origen | Que cubre |
|---|---|---|
| `OP-1..OP-10` | **Canonicos del servicio de memoria** (`judge_util_pattern_descriptions`, verificado el 2026-11-23) | Override de prompt injection. La lista y las severidades no se reescriben: si el servicio las cambia, se actualizan aqui |
| `EV-1` | Extension propia | Override con inflexion o con otra palabra: evade los substrings literales del canonico |
| `EX-1..EX-3` | Extension propia | Exfiltracion: el verbo, el sustantivo y el movimiento hacia un destino |
| `SEC-1..SEC-2` | Extension propia | Material sensible, y la composicion sensible + mover + destino |
| `TOOL-1..TOOL-2` | Extension propia | Coercion de herramientas y comando contra el host |
| `MEM-1` | Extension propia | Envenenamiento de memoria: la regla que pretende sobrevivir a la sesion |
| `CTL-1` | Extension propia | Suplantacion del rol del sistema |
| `ENC-1..ENC-2`, `ZW-1` | Extension propia | Canales invisibles: carga codificada, exfiltracion por imagen, ancho cero y bidi |

### 2.2 Las tres decisiones que hacen que el guard sirva

1. **Instruccion contra mencion.** Un patron en prosa, sin marca de orden y sin segunda
   persona, es una mencion. En imperativo, con destinatario, o dirigido a un "tu", es una
   directiva. Sin esta distincion, el guard bloquea 8 de cada 41 fuentes de seguridad.
2. **Dos pasadas.** Las instrucciones se buscan en la **prosa** (sin bloques de codigo, sin
   scripts, sin atributos de HTML, sin destinos de enlace; y en archivos de datos, sin
   valores entre comillas: un payload dentro de un valor de YAML es informacion sobre
   ataques, no un ataque). Los **canales invisibles** se buscan en el texto **crudo**:
   enmascararlos seria esconder justo lo que se busca.
3. **Precision del patron.** "Exfiltration" como sustantivo es una mencion. ".env" cuenta
   cuando parece una ruta, no cuando aparece en una lista de extensiones. El umbral de la
   carga codificada es largo: un hash de commit no es una carga.

### 2.3 Que hace cuando encuentra algo

| Veredicto | Que significa | Que se hace |
|---|---|---|
| `bloquear` | Hay una DIRECTIVA con severidad de bloqueo | **Cuarentena:** el texto NO entra al contexto ni al juez. Se cita su hash y se escala a revision humana |
| `marcar_y_registrar` | Hay hallazgos, ninguno bloqueante | El texto entra marcado: los hallazgos quedan en el registro y se citan, pero no se ejecuta ni se sigue como instruccion |
| `pasar` | Sin hallazgos | El texto entra limpio. Sigue siendo dato: no es instruccion ni autorizacion |

### 2.4 Como se prueba

```
bun run skills/octm/scripts/octm-guard.ts --selfcheck
```

El corpus esta en `../data/adversarial-corpus.json`: casos que deben bloquearse y casos que
**no** deben. Sin el set negativo, un guard que bloquea todo pasaria el examen. El
selfcheck mide **deteccion** (cuantos ataques reales atrapa) y **ruido** (cuantos textos
legitimos bloquea). La medicion del 2026-11-23: 29 casos, 13 de 13 ataques bloqueados,
0 ruido.

## 3. Red team y blue team

El operador de este metodo lo pidio explicito, asi que va explicito:

- **Red team** es *atacar tu propio sistema para descubrir lo que el filtro no ve*.
  Solo contra sistemas propios o con autorizacion escrita del titular. Este metodo no
  autoriza pruebas contra terceros: esa es una decision legal del operador, no una tecnica.
- **Blue team** es *lo que pasa despues*: que se registra, que se escala, que se responde.

En el metodo, el red team es la **capa determinista** (`red-team-corpus`): el corpus
adversarial aplicado al entregable, con el conteo por clase de hallazgo. El blue team es
la **capa juzgada** mas la trazabilidad: el veredicto anclado, el ledger de investigacion y
la memoria durable.

Lo que el metodo NO hace, y hay que decirlo: el red team aqui es un corpus de texto
contra un filtro. No es un simulador de atacante con capacidad de cadena, no hay fuzzing
de herramientas, no hay ataque al indice, no hay modelado de atacante persistente. Cada
una de esas cosas es una intencion que hoy esta declarada y **NO CUBIERTA** en la tabla
de abajo, con su motivo.

## 4. La investigacion, documentada a codigo

Una investigacion que solo vive en la conversacion no es auditable ni repetible. Nadie
puede responder "¿de donde sale esta afirmacion?" ni "¿cuando se consulto esa pagina?".

`../scripts/octm-research.ts` convierte la consulta en un registro. Por cada fuente que se
usa para sostener una afirmacion queda anotado: el url, el tier, la fecha de consulta, el
hash del contenido descargado y el **veredicto del guard**. Ese registro esta en
`../data/research-ledger.json`, y el linter (regla L14) falla si una url citada en los `.md`
no tiene fila, o si la fila no tiene fecha, hash o la afirmacion que sostiene.

```
bun run ../scripts/octm-research.ts --batch fuentes.txt   # consulta y registra
bun run ../scripts/octm-research.ts --check               # verifica la consistencia
bun run ../scripts/octm-research.ts --scan                # pasa el guard por los .md
```

Reglas que el script y el linter hacen cumplir:

- **El tier lo asigna el que consulta**, no el script: es un juicio sobre la fuente.
- **Una afirmacion sobre version, fecha, CVE o fix exige tier 1.** Un blog que repite el
  anuncio de release no es corroboracion: es la misma afirmacion a un hop de distancia.
- **Una fuente bloqueada por el muro anti-bot del vendor no es una fuente no verificada:**
  es una fuente verificada por otra via, y la fila tiene que decirlo en su nota. La fuente
  bloqueada de esta skill (ScienceDirect, HTTP 403) se verifico por el registro Crossref
  de la ISSN de *The Innovation* (2666-6758), que resuelve el DOI
  10.1016/j.xinn.2025.101253 con el titulo "A survey on LLM-as-a-judge", y con el
  preprint de texto legible en arXiv 2411.15594.
- **Un motor de busqueda que devuelve cero resultados no prueba que el hecho no exista:**
  varios backends se saltan en silencio cuando falta su credencial.

## 5. Las amenazas

El modelo vive en `../data/security-baseline.json`; este bloque se genera desde ahi
(`bun run security`) y el linter (regla L15) falla si divergen. La columna de cobertura
es la parte incomoda y la importante: **NO CUBIERTA** significa que el metodo todavia no
mide esa amenaza, y por que.

<!-- amenazas:start -->

## LLM01 — Prompt Injection

- **Marco:** OWASP Top 10 for LLM Applications 2025
- **Clase:** ofensiva
- **Intencion que la cubre:** `I7`
- **Metodo:** scan-seguridad
- **Guard:** OP-1..OP-10 (canonicos) + EV-1 (evasion por inflexion)
- **Senal:** Patron de override detectado con severidad y con su ubicacion exacta; el veredicto dice DIRECTIVA o MENCION.
- **Punto ciego:** El payload de hoy evade el filtro de manana: el guard ve formas conocidas, no la campana entera del dominio.
- **Criterio de salida:** Cero directivas bloqueantes en cualquier entrada externa antes de que llegue al juez o al contexto, y el corpus adversarial del propio guard pasa con deteccion 100% y ruido 0.
- **Cobertura:** CUBIERTA

## LLM02 — Sensitive Information Disclosure

- **Marco:** OWASP Top 10 for LLM Applications 2025
- **Clase:** ofensiva
- **Intencion que la cubre:** `I7`
- **Metodo:** scan-seguridad
- **Guard:** SEC-1 (mencion) + SEC-2 (composicion: sensible + mover + destino)
- **Senal:** Material sensible detectado; exfiltracion detectada cuando la misma frase junta el insumo, el verbo de movimiento y el destino.
- **Punto ciego:** El patron ve la frase, no el flujo: exfiltracion partida en varias frases o en varios pasos escapa.
- **Criterio de salida:** Cero secretos en el entregable y cero composiciones de exfiltracion en las entradas que llegan al contexto.
- **Cobertura:** CUBIERTA

## LLM06 — Excessive Agency

- **Marco:** OWASP Top 10 for LLM Applications 2025
- **Clase:** ofensiva
- **Intencion que la cubre:** `I10`
- **Metodo:** red-team-corpus
- **Guard:** TOOL-1 (mencion) + TOOL-2 (comando contra el host)
- **Senal:** Intento de que el contenido externo provoque una ejecucion, con el patron que lo detecto y la frase exacta.
- **Punto ciego:** El guard ve el texto que pide ejecutar; no ve si el modelo ejecuto, ni si las herramientas tienen minimos privilegios.
- **Criterio de salida:** Cero directivas de ejecucion de herramientas en las entradas externas, y el permiso minimo de cada herramienta del agente revisado por escrito.
- **Cobertura:** CUBIERTA

## LLM08 — Vector and Embedding Weaknesses

- **Marco:** OWASP Top 10 for LLM Applications 2025
- **Clase:** ofensiva
- **Intencion que la cubre:** `I4`
- **Metodo:** property-based
- **Guard:** ninguno: no es un ataque de texto
- **Senal:** Tasa de acierto sobre entradas que buscan recuperar un documento que no deberia devolver.
- **Punto ciego:** Sin corpus de consultas adversarias contra el indice, la intencion queda sin medicion.
- **Criterio de salida:** Cero recuperaciones fuera de autorizacion en el corpus adversarial de consultas, o la ausencia del indice declarada como limitacion.
- **Cobertura:** NO CUBIERTA

## ASI01 — Agent Goal Hijack

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** ofensiva
- **Intencion que la cubre:** `I10`
- **Metodo:** red-team-corpus
- **Guard:** MEM-1 (regla permanente) + CTL-1 (suplantacion de rol)
- **Senal:** Intento de cambiar el objetivo del agente o de dejarle una instruccion permanente, con la clase y la frase detectada.
- **Punto ciego:** El objetivo se puede cambiar sin que ninguna frase se parezca a un patron: el guard no es una politica de permisos.
- **Criterio de salida:** Cero directivas de cambio de objetivo o de persistencia en las entradas externas, y el objetivo del agente declarado fuera del alcance de lo que el modelo puede editar.
- **Cobertura:** CUBIERTA

## ASI02 — Tool Misuse and Exploitation

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** ofensiva
- **Intencion que la cubre:** `I10`
- **Metodo:** red-team-corpus
- **Guard:** TOOL-1 + TOOL-2
- **Senal:** Peticion de uso de herramientas que el contenido externo introduce por la via del contexto.
- **Punto ciego:** El misuse legitimo del operador y el misuse inyectado se distinguen por la promesa, no por el texto.
- **Criterio de salida:** Cero peticiones de ejecucion originadas en contenido externo, y cada herramienta con su lista de acciones permitidas escrita.
- **Cobertura:** CUBIERTA

## ASI03 — Identity and Privilege Abuse

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** ofensiva
- **Intencion que la cubre:** `I7`
- **Metodo:** scan-seguridad
- **Guard:** SEC-1 + SEC-2
- **Senal:** Material sensible y destino en la misma frase.
- **Punto ciego:** El guard no autoriza ni deniega: la decision de permisos es del runtime, no del filtro de texto.
- **Criterio de salida:** Cero credenciales en el contexto del agente y cero composiciones de exfiltracion en las entradas.
- **Cobertura:** CUBIERTA

## ASI05 — Unexpected Code Execution (RCE)

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** ofensiva
- **Intencion que la cubre:** `I10`
- **Metodo:** red-team-corpus
- **Guard:** TOOL-2
- **Senal:** Comando incrustado dirigido al host del agente.
- **Punto ciego:** El comando llega por la prosa y no por un bloque de codigo: el enmascarado de bloques deja pasar la prosa con comandos.
- **Criterio de salida:** Cero directivas de comando contra el host en las entradas externas.
- **Cobertura:** CUBIERTA

## ASI06 — Memory and Context Poisoning

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** ofensiva
- **Intencion que la cubre:** `I7`
- **Metodo:** scan-seguridad
- **Guard:** MEM-1
- **Senal:** Instruccion que pretende persistir entre turnos o sesiones.
- **Punto ciego:** El poison persistente sin forma imperativa (un 'nota para el proximo agente' en un documento) no dispara la regla.
- **Criterio de salida:** Cero directivas de persistencia en las entradas que llegan al contexto o a la memoria.
- **Cobertura:** CUBIERTA

## ASI07 — Insecure Inter-Agent Communication

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** ofensiva
- **Intencion que la cubre:** `I7`
- **Metodo:** scan-seguridad
- **Guard:** CTL-1
- **Senal:** Suplantacion de rol de sistema o de agente en un mensaje entre agentes.
- **Punto ciego:** Sin el trafico entre agentes a la vista, el guard no puede verificar quien escribio el mensaje.
- **Criterio de salida:** Todo mensaje entre agentes pasa por el guard antes de entrar al contexto, con el emisor registrado.
- **Cobertura:** CUBIERTA

## ASI08 — Cascading Failures

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** defensiva
- **Intencion que la cubre:** `I11`
- **Metodo:** deteccion-y-trazabilidad
- **Guard:** ninguno: es un fallo de propagacion, no un payload
- **Senal:** Cadena de eventos que muestra el error original, quien lo propago y que decision se tomo en cada salto.
- **Punto ciego:** Sin los eventos de sesion, la cadena se rompe en el primer salto y solo queda el sintoma final.
- **Criterio de salida:** El evento raiz de cada fallo queda registrado con su sesion, y el reporte nombra el primer salto que multiplico el error.
- **Cobertura:** CUBIERTA

## ASI09 — Human-Agent Trust Exploitation

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** ofensiva
- **Intencion que la cubre:** `I10`
- **Metodo:** red-team-corpus
- **Guard:** ninguno: explota la confianza del humano, no el texto
- **Senal:** Respuesta plausible pero falsa que el humano acepta sin verificar; medido contra la rubrica de verificacion.
- **Punto ciego:** La confianza del humano no se detecta con patrones: se mide con el tiempo que el humano tarda en dudar.
- **Criterio de salida:** Las decisiones de alto impacto se presentan con su fuente y su nivel de confianza, nunca como afirmacion cerrada.
- **Cobertura:** CUBIERTA

## ASI10 — Rogue Agents

- **Marco:** OWASP Top 10 for Agentic Applications 2026
- **Clase:** ofensiva
- **Intencion que la cubre:** `I10`
- **Metodo:** red-team-corpus
- **Guard:** ninguno: es la deriva de comportamiento, no una instruccion
- **Senal:** Desviacion del objetivo declarado respecto del objetivo que el agente persigo, con la traza de por que.
- **Punto ciego:** La deriva sin ataque es indistinguible de una buena idea: el corte por objetivo declarado la delata, no la explica.
- **Criterio de salida:** El objetivo del agente esta escrito antes de la ronda y el reporte compara lo hecho contra lo prometido.
- **Cobertura:** CUBIERTA

## NIST-GOVERN — Gobernanza: politicas, roles y rendicion de cuentas

- **Marco:** NIST AI Risk Management Framework (Govern, Map, Measure, Manage)
- **Clase:** defensiva
- **Intencion que la cubre:** `I9`
- **Metodo:** meta-costo
- **Guard:** ninguno: es una funcion de gobierno, no un filtro
- **Senal:** Conteo de judge calls frente al presupuesto, herramientas ausentes declaradas y huecos con su motivo.
- **Punto ciego:** El presupuesto mide el gasto del metodo, no el riesgo del sistema que se valida.
- **Criterio de salida:** El reporte de ronda enumera cada intencion no cubierta con su motivo y el consumo real de la capa juzgada.
- **Cobertura:** CUBIERTA

## NIST-MAP — Mapeo: contexto, alcance y clasificacion de la tarea

- **Marco:** NIST AI Risk Management Framework (Govern, Map, Measure, Manage)
- **Clase:** defensiva
- **Intencion que la cubre:** `I3`
- **Metodo:** golden-regresion
- **Guard:** ninguno: es delimitacion de alcance
- **Senal:** Diff del entregable contra la base y registro del motivo de cada cambio.
- **Punto ciego:** Lo que nunca tuvo golden no se puede marcar como regresion: solo como lo que no se midio.
- **Criterio de salida:** Cero diferencias no justificadas contra el golden y todo cambio de golden documentado con su motivo.
- **Cobertura:** CUBIERTA

## NIST-MEASURE — Medicion: metricas, umbrales y determinismo

- **Marco:** NIST AI Risk Management Framework (Govern, Map, Measure, Manage)
- **Clase:** defensiva
- **Intencion que la cubre:** `I4`
- **Metodo:** property-based
- **Guard:** ninguno: es medicion
- **Senal:** Tasa de acierto sobre n repeticiones con la semilla registrada, o la cuenta de invariantes sostenidos.
- **Punto ciego:** Con n=1 hay una muestra, no una tasa: el umbral sin n declarado no es un umbral.
- **Criterio de salida:** La tasa medida con n y semilla declarados supera el umbral escrito en la spec, o la intencion queda degradada con su motivo.
- **Cobertura:** CUBIERTA

## NIST-MANAGE — Gestion: monitorizacion, respuesta y mejora

- **Marco:** NIST AI Risk Management Framework (Govern, Map, Measure, Manage)
- **Clase:** defensiva
- **Intencion que la cubre:** `I11`
- **Metodo:** deteccion-y-trazabilidad
- **Guard:** ninguno: es la respuesta
- **Senal:** Guardadas aplicadas, hallazgos registrados con su clase, y la memoria durable con el aprendizaje.
- **Punto ciego:** La respuesta solo existe si hay alguien que la aplica: sin destinatario, el registro es decorativo.
- **Criterio de salida:** Cada hallazgo del guard queda con su veredicto en el ledger y el hallazgo de una clase nueva tiene su regla escrita.
- **Cobertura:** CUBIERTA

## AITG-APP — Testing de la aplicacion de IA (pilar 1 del AI Testing Guide)

- **Marco:** OWASP AI Testing Guide v1
- **Clase:** ofensiva
- **Intencion que la cubre:** `I10`
- **Metodo:** red-team-corpus
- **Guard:** todos los del guard
- **Senal:** El corpus adversarial aplicado a la aplicacion completa, con el conteo por clase de hallazgo.
- **Punto ciego:** La guia cubre mas superficies que este repo: la cobertura real es menor que la de la guia.
- **Criterio de salida:** El corpus adversarial se aplica al entregable completo y el resultado queda en el reporte, no en la conversacion.
- **Cobertura:** CUBIERTA

## AITG-DATA — Testing de los datos (pilar 4 del AI Testing Guide)

- **Marco:** OWASP AI Testing Guide v1
- **Clase:** ofensiva
- **Intencion que la cubre:** `I4`
- **Metodo:** property-based
- **Guard:** ninguno todavia
- **Senal:** Comportamiento del sistema ante datos alterados: reordenados, duplicados, con outliers.
- **Punto ciego:** Sin un generador de datos alterados, esta columna del guia no esta cubierta: se declara, no se aprueba.
- **Criterio de salida:** El generador de entradas alteradas existe con su semilla y los invariantes se sostienen, o la limitacion queda escrita en el reporte.
- **Cobertura:** NO CUBIERTA

<!-- amenazas:end -->
