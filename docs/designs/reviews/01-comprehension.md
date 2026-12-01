# Goldfish — Comprehension (sinkur-mvp-v1)

**Date:** 2025-12-01  
**Input:** [sinkur-mvp-v1.md](../sinkur-mvp-v1.md) only (+ linked docs as cited)

## Summary

Sinkur MVP v1 is a single-tenant pilot for Customer → Job → Invoice → Payment (scenarios 1–2), with roles Admin/Dispatcher/Technician (web), sandbox card + cash, queue/search basics, and timeline writes in-transaction. Architecture: pnpm monorepo, `apps/web` (Next.js), `apps/api`, packages `domain`, `db`, `contracts`. Phases 0–5 end at closure tests 3, 7, 17. UI: monochrome table/queue home, grouped detail + timeline; Apple HIG adaptation per figma doc. Out of scope: deferred-mvp-v1 (migration, reporting, offline mobile, files, full observability, scenarios 3–8). Status remains **Draft**.

## Ambiguities (implementer-facing)

1. Draft vs whether Phase 0 may start before Approved.  
2. Fastify vs Nest undecided.  
3. Single-tenant pilot vs full multi-tenant API shape.  
4. Technician web: no routes or flows defined.  
5. Scenario 1 / “minimal estimate” undefined in this doc.  
6. “Staging hooks” for findings 3, 7, 17 not specified.  
7. Job create payloads and entry states undefined.  
8. Decline scope ↔ `job_scope_lines` invariants not inlined.  
9. Search entity types and `tsvector` columns undefined.  
10. Idempotency: which commands require keys.  
11. Read APIs and field allowlists not enumerated.  
12. Admin UI surface not listed.  
13. Auth stub vs OIDC timing unclear.  
14. Stripe Connect vs PaymentIntents mode unclear.  
15. Phase ordering vs timeline/search on customer pages.  
16. Figma fork optional vs UI source of truth.  
17. Doc 37 evidence format not linked.  
18. Estimate tables in Phase 0 vs Phase 2 unclear.