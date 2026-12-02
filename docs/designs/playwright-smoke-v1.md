# Playwright office smoke v1

| Field | Value |
|-------|--------|
| **Status** | Approved |
| **Approved** | 2025-12-02 |
| **Owner** | Engineering |
| **Parent** | [31-testing-strategy.md](../31-testing-strategy.md), [sinkur-mvp-v1.md](sinkur-mvp-v1.md) §12 |

## 1. Policy

Every **technical implementation** that touches `apps/web` office or field routes ships in the same change set with:

1. API integration tests when behavior is on the API (existing `apps/api/test/integration/`).
2. **Playwright smoke** (`apps/web/e2e/`, tag `@smoke`) for each affected route or primary user path.

Smoke tests assume **synthetic pilot data** and dev auth via `.env` (`DEV_TENANT_ID`).

## 2. Scope (v1)

| Spec file | Covers |
|-----------|--------|
| `smoke-today.spec.ts` | `/` Today, briefing, schedule, follow-ups, map container |
| `smoke-queue.spec.ts` | `/queue` intake + job table |
| `smoke-crm.spec.ts` | `/customers`, `/customers/{id}`, `/invoices` |

Field `/my-jobs` — add smoke when field UX changes.

## 3. Run

Prereq: Postgres migrated, `DEV_TENANT_ID` in `.env`, **API :3001** and **web :3000** running.

```powershell
pnpm --filter @sinkur/web test:smoke
```

Or from repo root: `pnpm test:smoke`

First-time browser binaries:

```powershell
pnpm --filter @sinkur/web exec playwright install chromium
```

Smoke navigation uses `domcontentloaded` (see `apps/web/e2e/smoke.ts`) so MapLibre tile loads do not block `page.goto`.

## 4. Out of scope

Full scenario matrices, multi-tenant UI, Clerk login, payment card element, CI wiring (follow-up).

## 5. Verification

Pass all `@smoke` tests locally before marking a design implementation complete.