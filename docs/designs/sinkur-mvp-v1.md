# Sinkur MVP v1 — Implementation design

| Field | Value |
|-------|--------|
| **Status** | Approved |
| **Approved** | 2025-12-01 |
| **Owner** | Product / engineering |
| **Contract** | [docs/README.md](../README.md) Tier A; deferred: [deferred-mvp-v1.md](../deferred-mvp-v1.md) |
| **Reviews** | [reviews/01-comprehension.md](reviews/01-comprehension.md), [02-critic](reviews/02-critic.md), [03-readiness](reviews/03-readiness.md) |

Greenfield **application** code starts only after **Status: Approved** in this header.

## 1. Goal

Deliver a **pilot deployment** focused on **one live tenant** while keeping **multi-tenant data paths** (tenant_id on every row, membership checks) so doc [22](../22-multi-tenant-architecture.md) is testable in CI with a second synthetic tenant.

Core loop: **Customer → Job (dispatch) → Invoice → Payment** with lifecycles, permissions, and timeline facts per Tier A.

### In scope (MVP v1)

- [12-business-scenarios.md](../12-business-scenarios.md) **scenarios 1 and 2**
  - **Scenario 2:** emergency call, schedule, complete, decline additional scope, invoice performed scope, optional follow-on job link; cancel-before-labor path.
  - **Scenario 1 (thin):** Draft/Sent/Approved estimate → one job → complete → invoice → pay (no revision/supersession matrix in MVP).
- Roles: Admin, Dispatcher, Technician — **web only** (see pilot exception below).
- Stripe **PaymentIntents** sandbox + recorded cash ([28](../28-payment-processing.md)).
- Dispatch queue + customer/job reads; search v1 in phase 4.
- Timeline **writes** on every mutating command from phase 1; minimal timeline **read** on customer/job pages from phase 1.
- Closure evidence: findings **3, 7, 17** in phase 5; **1, 2** gate phase 3 payments ([38](../38-closure-test-plan.md)).

### Pilot exception (manifesto)

[02](../02-product-design-manifesto.md) mobile-first applies to **phase 2 native/field app**. MVP uses **responsive web** for technicians (`/my-jobs`) with 44px targets per [20](../20-design-system-spec.md).

### Out of scope

[deferred-mvp-v1.md](../deferred-mvp-v1.md). Estimate findings **10, 21**, migration **11–12**, privacy rehearsal **13**: deferred; staging uses **synthetic PII** only.

## 2. Resolved stack

| Layer | Choice | Notes |
|-------|--------|-------|
| Runtime | Node 22 LTS, TypeScript 5.x | — |
| Monorepo | pnpm workspaces | — |
| API | **Fastify 4.x** | Nest deferred |
| Web | Next.js App Router | Office + technician web |
| DB | PostgreSQL 16 | `docker-compose.yml` for local |
| ORM | Drizzle + SQL migrations | `packages/db/migrations/` |
| Auth | **Clerk** (OIDC + org/tenant mapping) | Auth0 rejected for pilot to reduce branching |
| Payments | Stripe PaymentIntents + webhooks (sandbox) | Not Connect production in MVP |
| Search v1 | PostgreSQL `tsvector` | Phase 4 |

## 3. Repository layout (normative paths)

```
/pnpm-workspace.yaml
/package.json
/docker-compose.yml
/.env.example
/apps/api/src/main.ts
/apps/api/src/routes/health.ts
/apps/api/test/integration/
/apps/web/app/(office)/queue|customers|jobs|invoices/
/apps/web/app/(field)/my-jobs/
/packages/db/drizzle.config.ts
/packages/db/migrations/
/packages/db/src/schema/
/packages/db/scripts/bootstrap-tenant.ts
/packages/contracts/openapi/v1.yaml
/packages/domain/src/<module>/
```

## 4. Environment variables

| Variable | Phase | Used by |
|----------|-------|---------|
| `DATABASE_URL` | 0+ | api, migrations |
| `API_PORT` | 0+ | default 3001 |
| `WEB_ORIGIN` | 0+ | CORS |
| `CLERK_SECRET_KEY` | 0+ | api session verify |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | 0+ | web |
| `SESSION_COOKIE_NAME` | 0+ | api |
| `TENANT_BOOTSTRAP_SECRET` | 0 | CLI bootstrap only |
| `STRIPE_SECRET_KEY` | 3+ | sandbox |
| `STRIPE_WEBHOOK_SECRET` | 3+ | sandbox |

## 5. Roles and technician model

- `staff_memberships.role`: `admin` | `dispatcher` | `technician` (per [13](../13-permissions-model.md)).
- `technicians`: optional 1:0..1 extension row when `role=technician`.
- **Office routes:** Admin + Dispatcher → `/queue`, `/customers/*`, `/jobs/*`, `/invoices/*`.
- **Field routes:** Technician → `/my-jobs`, `/jobs/{id}` (transitions: en_route, on_site, hold, complete only; no invoice issue).

## 6. Domain modules

Same modules as prior draft. Each command: **authz → lifecycle → persist → `timeline_events` in one transaction**. No outbox in MVP v1 (sync timeline insert; tsvector updated synchronously or on read until phase 4).

### Auth / revocation (phase 0 exit)

- Revalidate Clerk membership + local `staff_memberships` every request.
- Apply staff checks using matched tenant routes, independent of URL encoding. Without a local session, development identity fallback requires loopback development mode, no configured Clerk secret and no Authorization header.
- Persist `membership_revocations` (append-only): `subject`, `tenant_id`, `revoked_at` for doc [37](../37-finding-closure-register.md) finding **1** readiness.
- Phase 0 exit includes scripted test hook for restore rehearsal (doc 38 §1) before live pilot data.
- A logical restore over an existing business retains its current accounts, memberships, revocations and network settings. Invalidate all sessions. A fresh installation can only recover the access state available in the backup. Revalidate grants before opening access.

## 7. Data model

Tenant-scoped IDs on all rows.

**Migration order:** `tenants` → `staff_memberships` → `technicians` → `customers` → `properties` → `equipment` → `jobs` → `job_assignments` → `job_scope_lines` → `job_links` → `estimates` → `estimate_versions` (phase 2 tables may ship empty in phase 1 migration split) → `invoices` → `invoice_lines` → `payments` → `payment_attempts` → `timeline_events` → `idempotency_keys` → `membership_revocations`.

- `job_links`: `predecessor_job_id`, `successor_job_id`, `link_type` (`follow_on` | `callback`) for finding **3**.
- `payment_attempts`: `processor_reference` unique per tenant where set; supports lookup/reconcile (finding **2**).
- A work order reference identifies a job within a tenant, customer and exact unit-level property. Migration 0023 keeps one unassigned job per reference and allows separate properties on the same order. Historical imports must surface ambiguous references for review. Reopen an accepted record before changing its location. Existing linked jobs stay in history.
- Project inbox can create an unassigned job from a confirmed work order. Its form does not confirm a property, so a new document cannot automatically attach to a property-specific job, even when only one exists. Republishing the same source still returns the original job.

## 8. API surface

Prefix: `/v1/tenants/{tenantId}/...`

### Phase 0

- `GET /health` → `{ "status": "ok", "db": "connected" | "disconnected" }`
- Bootstrap: `packages/db/scripts/bootstrap-tenant.ts` (uses `TENANT_BOOTSTRAP_SECRET`) creates tenant + admin membership.

### Commands (mutations)

| Command | Roles | Idempotency-Key |
|---------|-------|-----------------|
| `POST .../customers` | admin, dispatcher | recommended |
| `GET .../customers`, `GET .../customers/{id}` | office | — |
| `POST .../jobs` | dispatcher | required |
| `GET .../jobs`, `GET .../jobs/{id}` | office; technician own assignment | — |
| `POST .../jobs/{id}/schedule` | dispatcher | required |
| `POST .../jobs/{id}/transitions` | dispatcher; technician (subset) | required |
| `POST .../jobs/{id}/decline-additional-scope` | dispatcher | required |
| `POST .../jobs` with `predecessorJobId` | dispatcher | required |
| `POST .../invoices/draft` | dispatcher | required; **409** if second draft same job |
| `POST .../invoices/{id}/issue` | dispatcher | required |
| `POST .../payments` | dispatcher, technician (collection grant) | required |
| `POST .../payments/reconcile` | admin | sandbox finding **2** hook |

**Idempotency:** same key + same intent returns original response; conflicting body → **409**.

### Job transitions (MVP subset, scenario 2)

| Transition | From (any of) | To |
|------------|---------------|-----|
| schedule | unscheduled | scheduled |
| en_route | scheduled | en_route |
| on_site | scheduled, en_route | on_site |
| hold | on_site, en_route | on_hold |
| complete | on_site | completed |
| cancel | open states (no performed scope rules per 09) | canceled |

### Timeline reads (phase 1 minimal)

- `GET .../customers/{id}/timeline?cursor=`
- `GET .../jobs/{id}/timeline?cursor=`

Full search/index polish in phase 4.

### Payment reconciliation (MVP)

Only apply a successful settlement to the matching tenant and invoice. In local rehearsals, sandbox receipts survive a logical restore and each unmatched receipt blocks new collection. The provider rehearsal must also prove lookup outside the restored database.

Before new `POST .../payments` on an invoice with uncertain state, call Stripe lookup by reference; block second collection if orphan settlement exists ([37](../37-finding-closure-register.md) #2). Late webhook adjudication preserves both attempts ([11](../11-payment-lifecycle.md)).

## 9. Web UI

[sinkur-ui-figma.md](sinkur-ui-figma.md) — office **table-first**; field **list + primary CTA**.

| Route | Audience | Pattern |
|-------|----------|---------|
| `/queue` | office | Data table |
| `/customers/{id}` | office | Grouped sections + timeline strip |
| `/jobs/{id}` | office | Full actions |
| `/invoices` | office | Invoice index + status filter |
| `/invoices/{id}` | office | Issue + collect; cash duplicate conflict UI |
| `/customers` | office | Customer directory + record edit |
| `/estimates/{id}` | office | Draft → send → approve (pilot); see [crm-essentials-v1.md](crm-essentials-v1.md) |
| `/my-jobs` | technician | List + `/jobs/{id}` limited actions |

**shadcn guard:** install components but **do not** import default violet theme; tokens in `apps/web/styles/tokens.css` from doc 02.

## 10. Scenario traceability (MVP)

| Step | Phase | API / UI |
|------|-------|----------|
| Scenario 2: open call | 1 | `POST /jobs`, `/queue` |
| Schedule + field complete | 1 | schedule, transitions, `/my-jobs` |
| Decline add-on + invoice | 2 | decline-additional-scope, invoice draft/issue |
| Follow-on job | 2 | `POST /jobs` + `predecessorJobId` |
| Scenario 1: estimate → job | 2 | estimate minimal + job |
| Pay card/cash | 3 | payments (after closure 1–2 sandbox) |
| Search | 4 | `GET /search` |

## 11. Phased delivery

| Phase | Deliverable | Exit criteria |
|-------|-------------|---------------|
| **0** | Repo, DB, Clerk auth, health, bootstrap | Migrations; tenant bootstrap; revocation table; health green |
| **1** | Customer, job, queue + my-jobs, timeline write+minimal read | Scenario 2 through complete (no invoice) |
| **2** | Estimate thin, invoice, decline scope, job links | Scenario 2 invoice; scenario 1 thin path |
| **2b** | Sandbox closure **1–2** | Doc 37 rows 1–2 evidence before phase 3 |
| **3** | Stripe + cash | Finding 7 test; reconcile endpoint |
| **4** | Search v1, timeline UX polish | Doc 14 spot-check |
| **5** | Closure 3, 7, 17 | [37](../37-finding-closure-register.md) evidence log |

**Evidence owner:** release owner appends [37](../37-finding-closure-register.md) evidence table per finding.

## 12. Testing

| Layer | Tool | Path |
|-------|------|------|
| Unit lifecycles | vitest | `packages/domain/src/**/*.test.ts` |
| API integration | vitest + DB | `apps/api/test/integration/*.test.ts` |
| Web smoke (optional) | playwright | `apps/web/e2e/` phase 2+ |

CI: ephemeral Postgres; **two tenants** in isolation tests for doc 22.

## 13. Contract index

Unchanged focus: 3, 7, 17, 13, 14, 22; payment 1–2 as gates not MVP features.

## 14. Resolved decisions

- [x] OIDC: **Clerk**
- [x] API: **Fastify 4.x**
- [x] Stripe: **PaymentIntents** sandbox (user supplies test keys in `.env`)
- [ ] Figma fork URL optional — [sinkur-ui-figma.md](sinkur-ui-figma.md) community kit + tokens sufficient for pilot

## 15. Approval

**Status: Approved** — 2025-12-01 (Goldfish Option A revision). Phase 0 scaffold per [EGM-WORKFLOW](../EGM-WORKFLOW.md).

## 8.1 Command schemas (Phase 1 wire contract)

Normative OpenAPI: [`packages/contracts/openapi/v1.yaml`](../../packages/contracts/openapi/v1.yaml). Summary:

| Endpoint | Request | Response |
|----------|---------|----------|
| `GET /health` | — | `{ status, db }` |
| `POST .../customers` | `{ name, phones?, email? }` | `{ id, ...customer }` |
| `GET .../jobs` | `?status=&cursor=&limit=` | `{ items[], nextCursor? }` |
| `POST .../jobs` | `{ customerId, propertyId?, type, predecessorJobId? }` | `{ id, status }` |
| `POST .../jobs/{id}/transitions` | `{ transition, note? }` | `{ id, status }` |
| `POST .../jobs/{id}/decline-additional-scope` | `{ lines: [{ description, reason }] }` | `{ jobId, declinedLineIds[] }` |
| `GET .../customers/{id}/timeline` | `?cursor=&limit=` | `{ items[{ type, at, payload }], nextCursor? }` |
