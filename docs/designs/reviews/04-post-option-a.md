# Goldfish — Post Option A triage

**Date:** 2025-12-01

Re-run skipped; **waivers** and resolution map below after [sinkur-mvp-v1.md](../sinkur-mvp-v1.md) revision and **Approved** status.

## Waivers

| Item | Resolution |
|------|------------|
| Figma fork URL | Waived — community kit + `sinkur-ui-figma.md` sufficient for pilot (MVP §14). |
| Full estimate matrix (findings 9/10/21) | Waived for MVP — scenario 1 **thin** path only (MVP §1). |
| Privacy rehearsal (finding 13) | Deferred — synthetic PII in staging (MVP §1). |
| Outbox / async timeline | Waived — sync insert in transaction (MVP §6). |

## Prior ambiguities (01-comprehension) — addressed in design

1. Framework picks → Fastify 4.x, Clerk (§2).
2. Tenancy → pilot + CI two-tenant (§1, §12).
3. Technician routes → `/my-jobs` (§5, §9).
4. Phase 0 vs Approved → Approved 2025-12-01; Phase 0 scaffold started.
5. JSON shapes → §8.1 + `packages/contracts/openapi/v1.yaml`.

## Still Phase 1+ implementation

OpenAPI details for payments, invoices, and estimates expand as those phases land; base paths and job/customer shapes are normative for Phase 1 start.