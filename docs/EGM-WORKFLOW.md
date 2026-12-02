# Elephant–Goldfish workflow (Cursor)

Sinkur uses the [Elephant–Goldfish Model](https://github.com/google/elephant-goldfish-model): design with context, review without chat history, then implement from approved specs.

## Roles

| Role | Session | Responsibility |
|------|---------|----------------|
| **Elephant** | Long project context | Contract docs, designs, trade-offs |
| **Goldfish** | Fresh subagent | Read design + cited specs only; critique |
| **You** | Human | Approve designs, triage findings |

## Artifacts

| Path | Purpose |
|------|---------|
| [docs/README.md](README.md) | Contract tiers A–D |
| [docs/designs/](designs/) | Approved implementation designs |
| [.dev/docs/reviews/](.dev/docs/reviews/) | Pre-approval review scratch (gitignored) |
| [38-closure-test-plan.md](38-closure-test-plan.md) | Post-build verification |

## When to use

| Change | Workflow |
|--------|----------|
| New feature, module, or schema | Update or add under `docs/designs/` → Goldfish → **Approved** → code |
| Bug fix within approved design | Code; note drift in design if behavior changes |
| Web/API feature or route change | Code + `apps/api/test/integration` as needed + `apps/web/e2e` `@smoke` per [playwright-smoke-v1.md](designs/playwright-smoke-v1.md) |
| One-line fix, typo | Skip EGM (smoke only if user-facing copy/selector breaks) |

## Build gate

Do **not** add application packages until [designs/sinkur-mvp-v1.md](designs/sinkur-mvp-v1.md) shows `Status: Approved`.

After implementation exists, run [38](38-closure-test-plan.md) and log [37](37-finding-closure-register.md).

## Goldfish (Cursor manual protocol)

Run **three separate** Task subagents. Each input: target design file + only documents linked inside it (not chat).

1. **Comprehension** — Summarize architecture; flag ambiguity.
2. **Critic** — Domain, security, tenancy, payments, UI vs [02](02-product-design-manifesto.md) and [20](20-design-system-spec.md).
3. **Readiness** — Missing paths, types, endpoints, migrations, tests.

Write reports to `docs/designs/reviews/` (or `.dev/docs/reviews/` if gitignored). Triage → revise design → re-run failed stages → set **Approved**.

**2025-12-01 run:** [01-comprehension](designs/reviews/01-comprehension.md), [02-critic](designs/reviews/02-critic.md), [03-readiness](designs/reviews/03-readiness.md).