# Goldfish — Critic (sinkur-mvp-v1 + UI + policy)

**Date:** 2025-12-01

## Critical

- Draft status vs build gate — resolve §11 then Approve.
- Closure **1–2** not in phases; gate payments phase on sandbox proofs per [38](../../../38-closure-test-plan.md).
- Payment restore/reconcile not in API or schema (finding 2).
- Single-tenant pilot vs multi-tenant contract — state pilot isolation + CI waiver policy.
- Revocation/replay (finding 1) not in auth schema or phase 0 exit.

## High

- Idempotency scope per command; payment late settlement (finding 6).
- Follow-on job link after declined scope (finding 3).
- Cash duplicate (7) — test in phase 3 not only phase 5.
- One invoice draft concurrency (17).
- Scenario step → phase/API/UI matrix missing.
- Estimate findings 9/10/21 — narrow scenario 1 or add minimal states.
- Collection grant (8) for partial pay.
- Timeline **write** from phase 1; clarify read vs phase 4.
- Pick OIDC vendor before auth implementation.

## Medium

- Pick Fastify **or** Nest.
- Stripe integration mode (PaymentIntents + webhooks for pilot).
- Mobile-first manifesto exception for web-only technician MVP.
- Office table vs field frames in figma doc.
- shadcn theme guard checklist in §7.
- Synthetic staging data until privacy finding 13 rehearsed.
- Evidence owner for doc 37 during build.