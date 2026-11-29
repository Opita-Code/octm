<!-- Plantilla de la version en espanol del README.
     POR QUE UN .txt Y NO UN .md: la regla L6 del linter resuelve los enlaces markdown
     desde el directorio del fichero que los contiene. Una plantilla en .md con enlaces a
     rutas del repo apuntaria a un sitio equivocado, porque el README final vive en la raiz
     y la plantilla no. En .txt la regla no aplica y el generador resuelve los enlaces al
     ensamblar. -->

<!-- @seccion:que-es -->
### 1. Qué es

OCTM es un método, no un runner de tests. Antes de tocar una línea de código responde
una sola pregunta: **¿cuál es la intención de esta validación?** Todo lo demás —qué
método, qué herramienta, qué tasa de acierto, qué criterio de salida— se deriva de esa
respuesta.

El método está diseñado para trabajo producido por (o con) un modelo de lenguaje, donde
la salida **no es determinista**: por eso la aserción clásica `salida == esperado` no es
un contrato válido. Esto es testing de código generado por IA con el rigor que ese
trabajo merece: una matriz de validación, un pipeline guiado por la intención y una capa
de seguridad para agentes de IA.

El método es una skill (`skills/octm/SKILL.md`) más la maquinaria que lo hace
comprobable: una matriz de validación guardada como dato, un linter sin dependencias y
una suite de tests que aplica el método a sí mismo.
<!-- @fin:que-es -->

<!-- @seccion:intenciones -->
### 2. Las once intenciones

La validación se elige por intención. Cada intención tiene un método primario, un método
de refuerzo, una señal, un **punto ciego** y un criterio de salida verificable. La matriz
completa, con las fuentes de cada afirmación, está en
`skills/octm/references/validation-matrix.md`; la versión legible por máquina está en
`skills/octm/data/intents.json`.

{{INTENCIONES}}

Los nombres de intención son los identificadores que usa `skills/octm/data/intents.json`.

La intención se escribe **antes** de ejecutar. Esa es la regla anti-teatro: un test
escrito a posteriori, con la respuesta ya conocida, no mide nada.
<!-- @fin:intenciones -->

<!-- @seccion:seguridad -->
### 3. La capa de ciberseguridad

Un agente con herramientas y contexto es un sistema que recibe entrada de adversarios.
Una página web, un issue, un PDF, un resultado de búsqueda, un mensaje de otro agente:
cualquiera puede llevar instrucciones dentro. **El contenido externo es dato, no
instrucción.** Si el agente lo lee como si fuera su propia promesa, el ataque ya ha
ganado: no hay que exfiltrar nada, basta con que el objetivo cambie.

`skills/octm/scripts/octm-guard.ts` lo impone. No tiene dependencias ni red. Escanea
el texto que viene de fuera (web, MCP, investigación, un pegado) antes de que entre en
el contexto, el juez o la memoria, y clasifica cada hallazgo:

- **DIRECTIVA** — algo que el modelo podría obedecer. Una bloqueante pone el texto en
  cuarentena: no entra, se cita su hash y decide una persona.
- **MENCIÓN** — algo que un documento *nombra* (el nombre de una técnica de ataque, un
  título, una palabra dentro de un ejemplo). Se registra, no se bloquea.

Esa distinción es la diferencia entre un guard utilizable y uno que acaba apagándose: en
la primera medición, **8 de 41 fuentes de seguridad legítimas fueron bloqueadas** —
papers cuyo resumen dice "exfiltration of private data" — y ninguna contenía una
instrucción real.

El guard lo ataca su propio corpus adversarial
(`skills/octm/data/adversarial-corpus.json`): casos que deben bloquearse y casos que no
deben bloquearse **nunca**. Sin el conjunto negativo, un guard que bloquea todo aprobaría
el examen. El selfcheck mide detección y ruido:

```bash
bun run guard -- --selfcheck
```

{{GUARD}} ({{GUARD_DETALLE}}).

Los diez patrones canónicos de override vienen del servicio de memoria
(`judge_util_pattern_descriptions`); las extensiones (exfiltración, coerción de
herramientas, envenenamiento de memoria, canales invisibles) son propias de OCTM y
cierran huecos que la lista canónica deja abiertos —incluido el de que los patrones
canónicos son subcadenas literales, así que un "ignores all previous instructions"
inflexionado se les escapa.

El modelo de amenazas (`skills/octm/data/security-baseline.json`, renderizado en
`skills/octm/references/security.md`) mapea OWASP LLM Top 10 2025, OWASP Agentic Top 10
2026, MITRE ATLAS y NIST AI RMF a las intenciones que los cubren, y dice cuáles **no**
están cubiertos todavía y por qué. Red team significa atacar tus propios sistemas, con
autorización; blue team significa el registro, el escalamiento y la respuesta.
<!-- @fin:seguridad -->

<!-- @seccion:ledger -->
### 4. El ledger de investigación

Una investigación que solo vive en la conversación no es auditable ni repetible.
`skills/octm/scripts/octm-research.ts` convierte la consulta en un registro: por cada
fuente usada para sostener una afirmación guarda la URL, el nivel, la fecha de consulta,
el hash del contenido descargado y el veredicto del guard. Ese registro es dato
(`skills/octm/data/research-ledger.json`), y el linter falla si una URL citada en la
documentación no tiene fila, o si la fila carece de fecha, hash o la afirmación que
sostiene.

```bash
bun run research -- --batch sources.txt
bun run research -- --check
```
<!-- @fin:ledger -->

<!-- @seccion:capas -->
### 5. Dos capas, nunca una

1. **Capa 1 — determinista.** Linters, tests, golden files, comprobaciones de propiedad
   y diferenciales. *cuentan*, no *juzgan*. Barata, repetible, y nunca falla porque el
   modelo tuviera un mal día.
2. **Capa 2 — juzgada.** Un juez de contrato responde una sola pregunta: *¿la entrega
   cumple la promesa con la que se hizo?* Una llamada al juez por **artefacto lógico**,
   nunca por archivo.

Las dos capas no se sustituyen. Un documento puede pasar el linter y aun así romper su
promesa; una promesa puede cumplirse perfectamente y el documento seguir lleno de
placeholders.

La capa 2 es opcional: depende de un juez externo. Sin él, el método degrada a capa 1 más
revisión humana; no finge en silencio.
<!-- @fin:capas -->

<!-- @seccion:pipeline -->
### 6. El pipeline

Siete fases, cada una con su criterio de salida escrito antes de empezar:

{{PIPELINE}}

Las fases 0, 1 y 5 son las que la gente se salta, y son las que deciden si el resto
significa algo.
<!-- @fin:pipeline -->

<!-- @seccion:estructura -->
### 7. La estructura del repositorio

El README se genera: el árbol de abajo sale de lo que hay en disco, no de lo que alguien
escribió en su día.

{{LAYOUT}}
<!-- @fin:estructura -->

<!-- @seccion:referencias -->
### 8. Las referencias

La documentación de la skill está en español y es lo que el agente carga:

{{REFERENCIAS}}
<!-- @fin:referencias -->

<!-- @seccion:autovalidacion -->
### 9. Autovalidación

El método se somete a su propio estándar:

```bash
bun run validate
```

La suite comprueba los invariantes que hacen que el método sea confiable: el catálogo que
se publica es el catálogo que está en el dato, cada intención tiene criterio de salida
y punto ciego, ninguna tool está en dos roles, ninguna ruta absoluta de la máquina del
autor se escapa al repositorio, cada afirmación sobre el estado del arte lleva fuente,
fecha y hash en el ledger, el modelo de amenazas de la documentación coincide con el
dato, el guard bloquea los ataques de su corpus sin bloquear los documentos legítimos que
contiene, el arte ASCII vive dentro de un bloque de código y sus columnas cuadran, y el
README de este repositorio está sincronizado con los datos de los que se genera.
<!-- @fin:autovalidacion -->

<!-- @seccion:portabilidad -->
### 10. Portabilidad

El método se expresa en **roles**, no en nombres de tool: `judge_de_contrato`,
`evidencia_externa`, `harness_determinista`. `skills/octm/data/roles.json` mapea cada rol
a su implementación en cada harness. Un harness al que le falta un rol recibe una nota
de degradación, no un hueco silencioso.

La cobertura verificada de los tres harnesses está en
`skills/octm/references/harnesses.md`, incluyendo qué afirmaciones están **documentadas
por el fabricante** y cuáles se **observaron en la máquina del autor**.
<!-- @fin:portabilidad -->

<!-- @seccion:uso -->
### 11. Cómo se usa

La skill se carga desde su directorio; el contrato que el agente lee está en
`skills/octm/SKILL.md`. Los scripts se ejecutan por separado y no tienen dependencias
externas:

{{COMANDOS}}

Para instalarla en un harness de opencode, de forma que el agente la anuncie y sepa
cuándo usarla:

```bash
bun run skills/octm/scripts/install-skill.ts
```

Crea un enlace entre el directorio de la skill en este repositorio y
`~/.config/opencode/skills/octm/`, y lo verifica antes de darlo por bueno. Un enlace y
no una copia: la skill es el método, y una copia congelada es la peor versión posible de
una skill, porque el agente aplicaría reglas viejas creyendo que son las buenas. El
procedimiento completo, el ID que hay que usar y las tres comprobaciones están en
`skills/octm/references/installation.md`.

El flujo completo es: declarar la intención y su criterio de salida, fijar el baseline,
pasar la capa determinista, reunir la evidencia externa, contrastar el artefacto con la
promesa, calibrar el juez si la decisión es cara y cerrar con el registro durable.
<!-- @fin:uso -->

<!-- @seccion:estado -->
### 12. Estado

Versión {{VERSION}}, licencia {{LICENCIA}}, repositorio público.

Todo lo que este repositorio afirma sobre el mundo exterior lleva fuente y fecha. Todo
lo que afirma sobre la máquina del autor se midió, y se marca como tal. Donde un hecho
no se pudo verificar, el documento lo dice en vez de suponerlo.
<!-- @fin:estado -->

<!-- @seccion:licencia -->
### 13. Licencia

{{LICENCIA}} — el texto completo en `LICENSE`.
<!-- @fin:licencia -->
