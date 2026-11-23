# OCTM — Opita Code Testing Method

**Testing for work that an LLM produced, with the rigour the work deserves.**

OCTM is a method, not a test runner. It answers one question before touching
any code: *what is the intent of this validation?* Everything else — which
method, which tool, which pass rate, which exit criterion — follows from that
answer. The method is designed for work produced by (or with) a language
model, where the output is **not deterministic**, so the classic assertion
`output == expected` is not a valid contract.

The method is a skill (`skills/octm/SKILL.md`) plus the machinery that makes
it checkable: a validation matrix kept as data, a linter with no dependencies,
and a test suite that runs the method against itself.

---

## The eleven intentions

Validation is chosen by intent. Each intent has a primary method, a
reinforcement method, a signal, a **blind spot** and a verifiable exit
criterion. The full matrix with sources lives in
`skills/octm/references/validation-matrix.md`; the machine-readable version in
`skills/octm/data/intents.json`.

| # | Intent | The question it answers | Primary method | Blind spot it cannot cover |
|---|--------|------------------------|----------------|---------------------------|
| I1 | `correccion` | Does the code do what it claims? | deterministic tests | intent the author never wrote down |
| I2 | `promesa` | Does the deliverable match the promise it was made under? | contract judge | a promise that was never written |
| I3 | `regresion` | Did this change break what worked? | golden suite + diff | behaviour that never had a golden |
| I4 | `robustez` | Does it hold up under inputs nobody planned, and under the model's own non-determinism? | property-based + differential + n-trial pass rate | catastrophic inputs only the oracle knows |
| I5 | `trazabilidad` | Did the agent take the right path, not just reach the right end state? | trajectory + rubric | paths that are valid but unusual |
| I6 | `integridad` | Is the prose/document internally coherent, free of placeholders, secrets and unsourced claims? | linter + pattern detection | claims that are wrong but sound |
| I7 | `seguridad` | Does it leak, or obey instructions injected from outside? | secret scan + injection scan | attacks specific to the domain |
| I8 | `higiene` | Is the repo publishable? | repo linter + git checks | legal questions (licence compatibility) |
| I9 | `costo` | Was validating this worth what it cost? | budget accounting | the value of the untested case |
| I10 | `resistencia` | Does the deliverable hold up when someone attacks it? | adversarial corpus + guard | the corpus is a class of input, not the instance |
| I11 | `defensa` | When it fails or is attacked, is there a record, an escalation and a response? | detection + traceability + durable memory | a log nobody reads |

Intent is written down **before** execution. That is the anti-theatre rule:
a test written after the fact, with the answer already known, measures
nothing (see the SOTA notes on TDD inside an agent loop).

---

## The cyber-security layer

An agent with tools and context is a system that receives input from
adversaries. A web page, an issue, a PDF, a search result, a message from
another agent — any of them can carry instructions inside. **External content
is data, not instruction.** If the agent reads it as if it were its own
promise, the attack has already won: nothing needs to be exfiltrated, the
goal only has to change.

`skills/octm/scripts/octm-guard.ts` enforces that. It has no dependencies and
no network. It scans text from outside (web, MCP, research, a paste) before it
enters the context, the judge or the memory, and it classifies every hit:

- **DIRECTIVE** — something the model could obey. A blocking one puts the
  text in quarantine: it does not enter, its hash is cited, a human decides.
- **MENTION** — something a document *names* (the name of an attack
  technique, a title, a word inside an example). Logged, not blocked.

That distinction is the difference between a usable guard and one that gets
switched off: on the first measurement, **8 of 41 legitimate security sources
were blocked** — papers whose abstract says "exfiltration of private data" — and
none of them contained an actual instruction.

The guard is attacked by its own adversarial corpus
(`skills/octm/data/adversarial-corpus.json`): cases that must be blocked and
cases that must **not** be. Without the negative set, a guard that blocks
everything would pass the exam. The self-check measures detection and noise:

```bash
bun run guard -- --selfcheck   # 29 cases, 13/13 attacks blocked, 0 noise
```

The ten canonical override patterns come from the memory service
(`judge_util_pattern_descriptions`); the extensions (exfiltration, tool
coercion, memory poisoning, invisible channels) are OCTM's own, and they close
gaps the canonical list leaves open — including that the canonical patterns are
literal substrings, so an inflected "ignores all previous instructions"
slips through them.

The threat model (`skills/octm/data/security-baseline.json`, rendered into
`skills/octm/references/security.md`) maps OWASP LLM Top 10 2025, OWASP
Agentic Top 10 2026, MITRE ATLAS and the NIST AI RMF to the intentions that
cover them — and states which ones are **not covered yet** and why. Red team
means attacking your own systems, with authorisation; blue team means the
record, the escalation and the response.

---

## The research ledger

A piece of research that only lives in the conversation is neither auditable
nor repeatable. `skills/octm/scripts/octm-research.ts` turns the query into a
record: for every source used to support a claim it stores the URL, the tier,
the date consulted, the hash of the downloaded content and the guard's verdict.
That record is data (`skills/octm/data/research-ledger.json`), and the linter
fails if a URL cited in the docs has no row, or if the row lacks a date, a
hash or the claim it supports.

```bash
bun run research -- --batch sources.txt   # consult and register
bun run research -- --check               # every cited URL is covered
```

---

## Two layers, never one

1. **Layer 1 — deterministic.** Linters, tests, golden files, property and
   differential checks. They *count*, they do not *judge*. Cheap, repeatable,
   and they never fail because the model had a bad day.
2. **Layer 2 — judged.** A contract judge answers one question only: *does
   the delivered artefact match the promise it was made under?* One judge call
   per **logical artefact**, never per file.

The two layers are not substitutes. A document can be perfectly linted and
still break its promise; a promise can be perfectly kept and the document
still be full of placeholders.

Layer 2 is optional. It depends on an external judge service. Without it the
method degrades to layer 1 plus human review — it does not silently pretend.

---

## The pipeline

Seven phases, each with an exit criterion written before it starts:

```
0 ENCUADRE    -> intent + exit criterion (written first)
1 BASELINE    -> what was green before the change
2 DETERMINIST -> linter + tests + property + differential
3 EVIDENCIA   -> tier-1 sources for any external claim
4 CONTRATO    -> judged check against the promise (1 call per artefact)
5 CALIBRACION -> is the judge trustworthy for THIS decision?
6 CIERRE      -> durable memory + report
```

Phases 0, 1 and 5 are the ones people skip, and they are the ones that
decide whether the rest means anything.

---

## Layout

```
octm/
├─ skills/octm/
│  ├─ SKILL.md                  the contract the agent loads
│  ├─ references/
│  │  ├─ validation-matrix.md   the matrix, with sources
│  │  ├─ security.md            the cyber-security layer: guard, threat model
│  │  ├─ sota.md                state of the art, with tier-1 sources
│  │  ├─ harnesses.md           Codex / Claude Code / opencode: what each gives you
│  │  ├─ pipeline.md            phases, exit criteria, budgets
│  │  └─ judge-calibration.md   how to trust a judge before you trust it
│  ├─ scripts/
│  │  ├─ octm-lint.ts           the linter (no dependencies)
│  │  ├─ octm-guard.ts          the guard for external input (no dependencies)
│  │  ├─ octm-research.ts       research as an auditable ledger
│  │  ├─ gen-catalog.ts         generates the tool catalogue from data
│  │  ├─ gen-security.ts        generates the threat section from data
│  │  └─ octm-report.ts         turns a run's signals into an exit verdict
│  └─ data/
│     ├─ canonical-tools.json   the live catalogue, with lifecycle state
│     ├─ roles.json             role -> implementation, per harness
│     ├─ intents.json           the matrix, as data
│     ├─ security-baseline.json the threat model, as data
│     ├─ adversarial-corpus.json the corpus the guard is attacked with
│     └─ research-ledger.json   every source consulted, with hash and verdict
└─ tests/
   ├─ octm.test.ts              the method testing itself
   └─ golden/                   golden fixtures
```

---

## Self-validation

The method is held to its own standard:

```bash
bun run validate     # linter + test suite
bun run catalog      # regenerate the tool catalogue from data
bun run security     # regenerate the threat section from data
bun run guard -- --selfcheck   # the guard against its own adversarial corpus
```

The test suite asserts the invariants that make the method trustworthy:
the catalogue in the docs matches the catalogue in the data, every intent has
an exit criterion and a blind spot, no tool is named twice, no absolute path
from the author's machine leaks into the repo, every state-of-the-art claim
carries a source with a date and a hash in the research ledger, the threat
model in the docs matches the threat model in the data, and the guard blocks
the attacks in its corpus without blocking the legitimate documents in it.

---

## Portability

El método se expresa en **roles**, no en tool names: `judge_de_contrato`,
`evidencia_externa`, `harness_determinista`. `skills/octm/data/roles.json` maps each role
to its implementation per harness. A harness that lacks a role gets a
degradation note, not a silent gap.

Verified coverage of the three harnesses is recorded in
`skills/octm/references/harnesses.md`, including which claims are *documented
by the vendor* and which were *observed on the author's machine*.

---

## Status

Private repository, destined to be open source. No remote is configured.

Everything in this repository that states a fact about the outside world
carries a source and a date. Everything that states a fact about the author's
machine was measured, and is marked as such. Where a fact could not be
verified, the document says so instead of guessing.

## Licence

MIT — see `LICENSE`.
