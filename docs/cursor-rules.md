# Cursor rules

Installed at `.cursor/rules/` and root `.gitignore` (2025-12-01). Reference copy:

## `.cursor/rules/egm-workflow.mdc`

```markdown
---
description: Elephant-Goldfish build gate and contract tiers
alwaysApply: true
---

# EGM build gate

- Do not scaffold apps, packages, or migrations until `docs/designs/sinkur-mvp-v1.md` has `Status: Approved`.
- Implement from approved designs plus Tier A docs in `docs/README.md`.
- Do not treat `docs/archive/36-architecture-gap-analysis.md` as open requirements; use `docs/37-finding-closure-register.md` and lifecycles.
- New features: document in `docs/designs/` before code.
```

## `.cursor/rules/sinkur-ui.mdc`

```markdown
---
description: Monochrome industrial UI — no generic AI dashboards
globs: apps/web/**/*
alwaysApply: false
---

# Sinkur UI

Follow `docs/02-product-design-manifesto.md` and `docs/20-design-system-spec.md`.

- Monochrome first; semantic color only for success, warning, danger (always paired with text).
- Forbidden: gradients, glassmorphism, decorative illustrations, neon accents, dashboard card grids as home.
- Dispatch: search + data tables; history: timelines; one primary action per major region.
- Adapt Apple HIG spacing per `docs/designs/sinkur-ui-figma.md`; not system blue as brand primary.
```

## `.gitignore` additions

```
.dev/docs/*
!.dev/docs/reviews/
!.dev/docs/reviews/.gitkeep
node_modules/
dist/
.next/
.env
.env.*
!.env.example
```

Create `.dev/docs/reviews/.gitkeep` for Goldfish outputs.