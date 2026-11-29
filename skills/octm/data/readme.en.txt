<!-- Plantilla de la version en ingles del README. Mismas secciones, mismo orden, que
     data/readme.es.txt: el generador falla si no se corresponden. -->

<!-- @seccion:que-es -->
### 1. What it is

OCTM is a method, not a test runner. Before touching any code it answers one question:
**what is the intent of this validation?** Everything else — which method, which tool,
which pass rate, which exit criterion — follows from that answer.

The method is designed for work produced by (or with) a language model, where the output
**is not deterministic**: the classic assertion `output == expected` is not a valid
contract. This is LLM testing and AI code quality work with the rigour that work
deserves: a validation matrix, an intent-driven pipeline, and a security layer for AI
agents.

The method is a skill (`skills/octm/SKILL.md`) plus the machinery that makes it
checkable: a validation matrix kept as data, a linter with no dependencies, and a test
suite that runs the method against itself.
<!-- @fin:que-es -->

<!-- @seccion:intenciones -->
### 2. The eleven intentions

Validation is chosen by intent. Each intent has a primary method, a reinforcement
method, a signal, a **blind spot** and a verifiable exit criterion. The full matrix,
with the sources behind every claim, lives in
`skills/octm/references/validation-matrix.md`; the machine-readable version in
`skills/octm/data/intents.json`.

{{INTENCIONES}}

The intent names are the identifiers used in `skills/octm/data/intents.json`.

Intent is written down **before** execution. That is the anti-theatre rule: a test
written after the fact, with the answer already known, measures nothing.
<!-- @fin:intenciones -->

<!-- @seccion:seguridad -->
### 3. The cyber-security layer

An agent with tools and context is a system that receives input from adversaries. A web
page, an issue, a PDF, a search result, a message from another agent — any of them can
carry instructions inside. **External content is data, not instruction.** If the agent
reads it as if it were its own promise, the attack has already won: nothing needs to be
exfiltrated, the goal only has to change.

`skills/octm/scripts/octm-guard.ts` enforces that. It has no dependencies and no
network. It scans text from outside (web, MCP, research, a paste) before it enters the
context, the judge or the memory, and it classifies every hit:

- **DIRECTIVE** — something the model could obey. A blocking one puts the text in
  quarantine: it does not enter, its hash is cited, a human decides.
- **MENTION** — something a document *names* (the name of an attack technique, a title, a
  word inside an example). Logged, not blocked.

That distinction is the difference between a usable guard and one that gets switched
off: on the first measurement, **8 of 41 legitimate security sources were blocked** —
papers whose abstract says "exfiltration of private data" — and none of them contained
an actual instruction.

The guard is attacked by its own adversarial corpus
(`skills/octm/data/adversarial-corpus.json`): cases that must be blocked and cases that
must **not** be. Without the negative set, a guard that blocks everything would pass the
exam. The self-check measures detection and noise:

```bash
bun run guard -- --selfcheck
```

{{GUARD}} ({{GUARD_DETALLE}}).

The ten canonical override patterns come from the memory service
(`judge_util_pattern_descriptions`); the extensions (exfiltration, tool coercion, memory
poisoning, invisible channels) are OCTM's own, and they close gaps the canonical list
leaves open — including that the canonical patterns are literal substrings, so an
inflected "ignores all previous instructions" slips through them.

The threat model (`skills/octm/data/security-baseline.json`, rendered into
`skills/octm/references/security.md`) maps OWASP LLM Top 10 2025, OWASP Agentic Top 10
2026, MITRE ATLAS and NIST AI RMF to the intentions that cover them — and states which
ones are **not covered yet** and why. Red team means attacking your own systems, with
authorisation; blue team means the record, the escalation and the response.
<!-- @fin:seguridad -->

<!-- @seccion:ledger -->
### 4. The research ledger

A piece of research that only lives in the conversation is neither auditable nor
repeatable. `skills/octm/scripts/octm-research.ts` turns the query into a record: for
every source used to support a claim it stores the URL, the tier, the date consulted,
the hash of the downloaded content and the guard's verdict. That record is data
(`skills/octm/data/research-ledger.json`), and the linter fails if a URL cited in the
docs has no row, or if the row lacks a date, a hash or the claim it supports.

```bash
bun run research -- --batch sources.txt
bun run research -- --check
```
<!-- @fin:ledger -->

<!-- @seccion:capas -->
### 5. Two layers, never one

1. **Layer 1 — deterministic.** Linters, tests, golden files, property and differential
   checks. They *count*, they do not *judge*. Cheap, repeatable, and they never fail
   because the model had a bad day.
2. **Layer 2 — judged.** A contract judge answers one question only: *does the delivered
   artefact match the promise it was made under?* One judge call per **logical
   artefact**, never per file.

The two layers are not substitutes. A document can be perfectly linted and still break
its promise; a promise can be perfectly kept and the document still be full of
placeholders.

Layer 2 is optional. It depends on an external judge service. Without it the method
degrades to layer 1 plus human review — it does not silently pretend.
<!-- @fin:capas -->

<!-- @seccion:pipeline -->
### 6. The pipeline

Seven phases, each with its exit criterion written before it starts:

{{PIPELINE}}

Phases 0, 1 and 5 are the ones people skip, and they are the ones that decide whether
the rest means anything.
<!-- @fin:pipeline -->

<!-- @seccion:estructura -->
### 7. The repository layout

This README is generated: the tree below comes from what is on disk, not from what
somebody wrote once upon a time.

{{LAYOUT}}
<!-- @fin:estructura -->

<!-- @seccion:referencias -->
### 8. The references

The reference documents are written in Spanish; this is what the agent loads:

{{REFERENCIAS}}
<!-- @fin:referencias -->

<!-- @seccion:autovalidacion -->
### 9. Self-validation

The method is held to its own standard:

```bash
bun run validate
```

The test suite asserts the invariants that make the method trustworthy: the catalogue in
the docs matches the catalogue in the data, every intent has an exit criterion and a
blind spot, no tool is named twice, no absolute path from the author's machine leaks
into the repository, every state-of-the-art claim carries a source with a date and a
hash in the research ledger, the threat model in the docs matches the threat model in
the data, the guard blocks the attacks in its corpus without blocking the legitimate
documents in it, the ASCII art lives inside a code block and its columns line up, and
this README is in sync with the data it is generated from.
<!-- @fin:autovalidacion -->

<!-- @seccion:portabilidad -->
### 10. Portability

The method is expressed in **roles**, not in tool names: `judge_de_contrato`,
`evidencia_externa`, `harness_determinista`. `skills/octm/data/roles.json` maps each
role to its implementation per harness. A harness that lacks a role gets a degradation
note, not a silent gap.

Verified coverage of the three harnesses is recorded in
`skills/octm/references/harnesses.md`, including which claims are *documented by the
vendor* and which were *observed on the author's machine*.
<!-- @fin:portabilidad -->

<!-- @seccion:uso -->
### 11. How to use it

The skill is loaded from its directory; the contract the agent reads is in
`skills/octm/SKILL.md`. The scripts run on their own and have no external dependencies:

{{COMANDOS}}

To install it in an opencode harness, so that the agent announces it and knows when to use
it:

```bash
bun run skills/octm/scripts/install-skill.ts
```

It creates a link between the skill's directory in this repository and
`~/.config/opencode/skills/octm/`, and verifies it before calling it done. A link, not a
copy: the skill is the method, and a frozen copy is the worst possible version of a
skill, because the agent would apply old rules believing they were the current ones. The
full procedure, the ID to use and the three checks are in
`skills/octm/references/installation.md`.

The full flow is: declare the intent and its exit criterion, fix the baseline, run the
deterministic layer, gather the external evidence, check the artefact against the
promise, calibrate the judge if the decision is expensive, and close with the durable
record.
<!-- @fin:uso -->

<!-- @seccion:estado -->
### 12. Status

Version {{VERSION}}, licence {{LICENCIA}}, public repository.

Everything in this repository that states a fact about the outside world carries a source
and a date. Everything that states a fact about the author's machine was measured, and
is marked as such. Where a fact could not be verified, the document says so instead of
guessing.
<!-- @fin:estado -->

<!-- @seccion:licencia -->
### 13. Licence

{{LICENCIA}} — the full text in `LICENSE`.
<!-- @fin:licencia -->
