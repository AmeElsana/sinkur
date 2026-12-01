# Goldfish — Implementation readiness

**Date:** 2025-12-01

## Ready now

Stack, repo layout, domain modules, table names, API command list, web routes, phase goals — sufficient to **plan** Phase 0.

## Blockers before Phase 0

- Status **Approved** (process).
- `.env.example` contract; migration order; Fastify vs Nest **pick one**.
- Auth stub + tenant bootstrap shape; `GET /health` contract.
- Normative file paths (`drizzle.config`, migrations dir, openapi path).
- Test runner + directory layout.

## Blockers before Phase 1

- JSON request/response per command; job transition matrix (MVP subset).
- Role → command matrix; technician routes (`/my-jobs`).
- Queue list `GET` + timeline read on customer/job for UI.
- Timeline: write in transaction from phase 1; read API can wait for phase 4 if UI lists events minimally.

## Recommended doc additions

Addressed in **sinkur-mvp-v1.md** revision (2025-12-01): env table, migration order, Fastify 4.x, Clerk, bootstrap CLI, roles/technician routes, timeline write+minimal read, payment reconcile, phase 2b gates 1–2.