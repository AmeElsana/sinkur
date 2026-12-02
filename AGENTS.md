# Agent instructions (Sinkur)

EGM artifact directory: `.dev/docs`

## Build rules

1. **No greenfield application code** without `Status: Approved` on [docs/designs/sinkur-mvp-v1.md](docs/designs/sinkur-mvp-v1.md).
2. **Product contract:** [docs/README.md](docs/README.md) Tier A; do not use [archive/36](docs/archive/36-architecture-gap-analysis.md) as active policy.
3. **UI:** [docs/02-product-design-manifesto.md](docs/02-product-design-manifesto.md), [docs/20-design-system-spec.md](docs/20-design-system-spec.md), [docs/designs/sinkur-ui-figma.md](docs/designs/sinkur-ui-figma.md). No gradient dashboards, default purple shadcn theme, or card-grid home.
4. **Lifecycles win** over convenience; see [docs/35-acceptance-criteria-master.md](docs/35-acceptance-criteria-master.md).
5. **Drift:** If code diverges from design, update the design doc in the same change set.
6. **Smoke:** After technical implementation touching web or API routes, extend integration tests and Playwright `@smoke` ([playwright-smoke-v1.md](docs/designs/playwright-smoke-v1.md)); run `pnpm test:smoke` with API and web up.

## Workflow

See [docs/EGM-WORKFLOW.md](docs/EGM-WORKFLOW.md).

## Cursor rules (copy to `.cursor/rules/` when not in plan mode)

See [docs/cursor-rules.md](docs/cursor-rules.md).