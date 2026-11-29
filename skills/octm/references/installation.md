# Instalación: dónde vive la skill y cómo se instala

La skill OCTM es un directorio con un `SKILL.md`. Para que el harness la anuncie, ese
directorio tiene que estar en una fuente de skills que el harness recorra, y la fuente
global del usuario es `~/.config/opencode/skills/`. Un directorio con `SKILL.md` es **una**
skill: el harness no busca dentro ([opencode.ai/docs/skills](https://opencode.ai/docs/skills/),
consultado el 2026-11-28).

## El procedimiento

```bash
bun run skills/octm/scripts/install-skill.ts
```

Qué hace, en orden:

1. Calcula el origen —el directorio de la skill en este repositorio— y el destino
   (`~/.config/opencode/skills/octm`).
2. Si el destino ya es un enlace a este repositorio, no toca nada y lo dice.
3. Si el destino existe y **no** es un enlace a este repositorio, se niega: no borra el
   trabajo de otro. Con `--force` lo aparta con un backup con fecha, que tampoco es
   borrarlo.
4. Crea el enlace —junction en Windows, symlink en POSIX— y **verifica**: sin `SKILL.md`
   en el destino, la instalación no se da por buena.

## El backup va fuera del directorio de skills

Cuando algo se aparta, se aparta a `<padre>/skills.bak/`, que es hermano del directorio de
skills y no su interior. La razón es medida, no preventiva: el harness recorre el
directorio de skills y trata cada subdirectorio que tenga un `SKILL.md` como **una skill
más**. Un backup dentro se indexa como una skill duplicada, con un ID que no es válido, y
el harness deja de anunciar la original. Por eso el backup nunca va dentro.

## Por qué un enlace y no una copia

La skill es el método, y el método evoluciona. Una copia congelada es la peor versión
posible de una skill: el agente aplicaría reglas viejas creyendo que son las buenas, y
nadie se enteraría hasta que algo se rompa. Con un enlace, lo que el agente carga es
exactamente lo que hay en el repositorio.

Por eso **no hay opción de copia**: no es una funcionalidad que falte, es una que no debe
existir. `--check` dice en qué estado está la instalación.

## El ID

El ID sale del path, no del frontmatter: `~/.config/opencode/skills/octm/SKILL.md` da el
ID `octm`. El campo `name` del frontmatter es solo el nombre visible. El ID es lo que hay
que pasar a la tool de skills, y es *case-sensitive*: `octm`, no `OCTM`.

## Verificación

Tres comprobaciones, de la más barata a la más cara:

| # | Qué comprueba | Cómo |
|---|---|---|
| 1 | El destino apunta al repositorio y tiene `SKILL.md` | `bun run skills/octm/scripts/install-skill.ts --check` |
| 2 | La skill es operable: frontmatter, ID, description con triggers, referencias rotas, rutas de otra máquina, secretos | el validador de skills, sobre el directorio instalado |
| 3 | El harness la carga de verdad | la tool de skills, con el ID exacto |

El harness recarga las skills al guardar la configuración; `/reload` fuerza el ciclo. No
hace falta reiniciar.

## Un aviso del validador que no aplica a esta skill

El validador de skills genérico avisa cuando encuentra el fichero de tools canónicas pero no
el catálogo que las lista. Aquí el catálogo vive dentro del `SKILL.md`, entre los marcadores
`catalog:start` y `catalog:end`, y lo verifican las reglas L2, L3, L4 y L10 del linter de este
repositorio, que son más estrictas que el validador genérico. El aviso describe el layout de
otra skill, no un defecto de esta.

## Desinstalar

```bash
bun run skills/octm/scripts/install-skill.ts --uninstall
```

Quita el enlace del directorio global. Si lo que hay en el destino es un directorio real y
no un enlace a este repositorio, el script se niega: con `--uninstall --force` lo aparta
con un backup con fecha, en el directorio de backups. El repositorio no se toca en ninguno
de los dos casos, y en este script no hay ninguna operación que borre contenido: lo único
que se borra es el enlace, y solo cuando apunta a este repositorio.
