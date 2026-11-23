# Harnesses: Codex, Claude Code y opencode

El metodo se expresa en **roles**, no en nombres de tool, precisamente para que la misma
intencion se implemente igual en los tres harnesses y para que una capacidad ausente se
declare como ausencia y no como hueco silencioso.

Este documento separa tres cosas que se mezclan easy y no hay que mezclar:

- **VERIFICADO AQUI** — medido en la maquina del autor el 2026-11-23.
- **DOCUMENTADO** — lo que el vendor escribe; no se ejecuto aqui.
- **NO PRESENTE** — no hay instalacion local, asi que no hay nada que afirmar.

---

## 1. Estado verificado en esta maquina

Medido con el listado de MCP y el arbol de configuracion del autor, 2026-11-23:

| Servidor | Estado | Nota |
|---|---|---|
| `dark-memory` | conectado | 81 tools canonicas; verificado el catalogo vivo coincide exactamente |
| `dark-research` | conectado | 57 tools en el catalogo, de ellas 29 vivas, 20 deprecadas y 8 congeladas |
| `dark-copilot` | **caido** | la configuracion apunta a una ruta de binario que no existe en el disco |
| `cloudflare` | sin autenticar | pide OAuth; irrelevante para el metodo |

Entorno: Bun 1.4.5, Go 1.27.4, Git 2.56.1, sin Python instalado, sin Node instalado
(solo Bun). Por eso la maquinaria de OCTM esta escrita para Bun y sin dependencias: es el
unico runtime disponible y el que se puede exigir a cualquiera que clone el repo.

Configuracion presente: `~/.config/opencode/` con skills globales, agentes y bloque
`mcp.servers`. **No existe** `~/.claude/`, **no existe** `~/.codex/`: en esta maquina solo
esta instalado opencode.

## 2. Lo que aporta cada harness

### opencode — VERIFICADO AQUI

- **Skills**: se descubren en `~/.config/opencode/skills`, `~/.claude/skills`,
  `~/.agents/skills`, `.opencode/skills` y los equivalentes de proyecto. Un directorio con
  un `SKILL.md` es una skill; el ID se deriva del **path** (case sensitive), no del
  frontmatter. Los archivos de apoyo (`scripts/`, `references/`) no se cargan solos: el
  agente los lee si la skill lo indica.
- **Frontmatter**: `name` y `description` (sin `description` la skill **no se anuncia** al
  modelo). `metadata.opencode/autoinvoke: false` la oculta del listado del modelo pero
  sigue cargable por ID. **No existe campo de tools en el frontmatter**: una skill hibrida
  documenta en el cuerpo los nombres exactos de las tools MCP que usa.
- **MCP**: local por comando (stdio) o remoto por URL con OAuth. `codemode: false` expone
  las tools directamente en vez de a traves de Code Mode; `disabled: true` deja un servidor
  configurado sin conectarlo. "Las tools de MCP consumen contexto del modelo: agrega solo
  los servidores que necesites."
- **Permisos**: fuera de la skill, con reglas `{action:'skill', resource:'<id>',
  effect:'allow'|'ask'|'deny'}`.

Fuente: https://opencode.ai/docs/skills/ y https://opencode.ai/docs/mcp-servers/ (tier 1).

### Claude Code — DOCUMENTADO (sin instalacion aqui)

- **MCP**: `claude mcp add` para servidores remotos (OAuth por defecto) o locales; los
  conectores del directorio de Anthropic se instalan con el mismo mecanismo. La
  documentacion advierte explicitamente: "los servidores que traen contenido externo
  pueden exponerte a riesgo de inyeccion de prompt" — que es exactamente la intencion
  `seguridad` de OCTM.
- **Skills**: mismo formato de `SKILL.md` y las mismas rutas de descubrimiento por
  compatibilidad (`~/.claude/skills`, `.claude/skills`), lo que hace portable la skill de
  OCTM entre harnesses sin duplicarla.

Fuente: https://docs.claude.com/en/docs/claude-code/mcp (tier 1).

### Codex CLI — DOCUMENTADO (sin instalacion aqui)

- Agente de coding que corre localmente; licencia Apache-2.0; documentacion en
  `developers.openai.com/codex`.
- Soporta MCP y subagentes; el detalle de configuracion no se verifico en esta maquina.

Fuente: https://github.com/openai/codex (tier 1).

## 3. Como usa OCTM la pluralidad de harnesses

FrontierHarness Eval compara 21 configuraciones de harness, entre ellas Claude Code, Codex
CLI y opencode, con las mismas tareas fijadas y cuatro intentos puntuados por tarea. La
leccion que OCTM toma no es "el mejor harness", sino:

**El harness es parte de la medicion.** Si dos agentes con el mismo modelo producen
resultados distintos, la variable no es el modelo: es el harness (contexto, herramientas,
permisos, recuperacion). Por eso:

- **Comparacion diferencial entre harnesses**: la misma intencion, la misma entrada, el
  mismo criterio de salida, tres harnesses → tres senales. Si divergen, el informe dice
  que divergieron y cual fue el criterio comun, en vez de elegir el que mejor salio.
- **No se mezclan harnesses en una misma medicion**: una corrida usa un harness. La
  comparacion se hace entre corridas con el mismo criterio, no dentro de una.
- **El budget por corrida**: cuatro intentos por tarea (el patron de FrontierHarness) es
  un suelo razonable para una tasa, no un techo.

### Equivalencias de rol por harness

| Rol | opencode | Claude Code | Codex CLI |
|---|---|---|---|
| `harness_determinista` | nativo (`bun test`, `go test`, `git`) | nativo (Bash) | nativo (shell) |
| `plan_de_promesa` | MCP dark-memory | MCP dark-memory | MCP dark-memory |
| `juez_de_contrato` | MCP dark-memory | MCP dark-memory | MCP dark-memory |
| `evidencia_externa` | MCP dark-research | MCP dark-research | MCP dark-research |
| `navegacion_y_dominio` | MCP dark-copilot (caido hoy) | MCP dark-copilot | MCP dark-copilot |
| `memoria_durable` | MCP dark-memory | MCP dark-memory | MCP dark-memory |

La mayoria de los roles coinciden porque son **MCP**, y MCP es el mismo protocolo en los
tres clientes. Lo que cambia no es la capacidad sino la **configuracion** (como se registra
el servidor, con que credenciales) y las **herramientas nativas** del harness. Por eso el
metodo define el rol una vez y la implementacion por harness en los datos.

## 4. Reglas de portabilidad

1. **El SKILL.md no depende del harness**: describe roles, metodos y criterios. Los
   nombres exactos de las tools MCP estan en el catalogo generado, que se regenera con un
   comando cuando el catalogo del servidor cambia.
2. **Los scripts se ejecutan con Bun** porque es el runtime disponible; no dependen del
   harness, solo del repositorio.
3. **Lo que no se puede portar se declara**: si un harness no ofrece un rol, la
   degradacion va escrita en el reporte de la ronda, no en un chat.
4. **La comparacion entre harnesses es una intencion mas** (`differential`), con su
   criterio de salida y su punto ciego: las dos Corridas pueden fallar igual.
