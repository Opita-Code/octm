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

## The nine intentions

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

Intent is written down **before** execution. That is the anti-theatre rule:
a test written after the fact, with the answer already known, measures
nothing (see the SOTA notes on TDD inside an agent loop).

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
│  │  ├─ sota.md                state of the art, with tier-1 sources
│  │  ├─ harnesses.md           Codex / Claude Code / opencode: what each gives you
│  │  ├─ pipeline.md            phases, exit criteria, budgets
│  │  └─ judge-calibration.md   how to trust a judge before you trust it
│  ├─ scripts/
│  │  ├─ octm-lint.ts           the linter (no dependencies)
│  │  ├─ gen-catalog.ts         generates the tool catalogue from data
│  │  └─ octm-report.ts         turns a run's signals into an exit verdict
│  └─ data/
│     ├─ canonical-tools.json   the live catalogue, with lifecycle state
│     ├─ roles.json             role -> implementation, per harness
│     └─ intents.json           the matrix, as data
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
```

The test suite asserts the invariants that make the method trustworthy:
the catalogue in the docs matches the catalogue in the data, every intent has
an exit criterion and a blind spot, no tool is named twice, no absolute path
from the author's machine leaks into the repo, and every state-of-the-art
claim carries a source.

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
