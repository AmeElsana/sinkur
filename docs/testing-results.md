# Sinkur testing results

Each entry names the exact revision tested, the commands run and the outcome. Results are only claimed for what was actually run. Newest entries first.

## Phase 1 — onboarding and navigation, 2026-12-31

| Check | Result |
| --- | --- |
| Migration 0014 (`business_profiles`) on existing database | Pass |
| `pnpm typecheck` | Pass |
| API unit tests | 26/26 pass (adds profile validation, trade catalog, review ordering, emergency detection) |
| API integration tests | 27/27 pass (adds profile save/edit/role check, review queue with urgent emergency, invoice reference search) |
| Web production build | Pass |
| Playwright `@smoke` on production build | 15/15 pass (adds `smoke-onboarding.spec.ts`) |
| Browser walk-through on a reset tenant | `/` → `/setup` business step → "Skip email for now" → Today with Needs review notice; profile persisted with two trades; onboarding marked complete |

Test fixes made during this phase, both caused by data left from earlier runs on the same database rather than application regressions:

- `dispatch-assistant.test.ts` booked the same technician exactly 1,000 days ahead on every run, so a second run within an hour overlapped the first booking. It now picks a random far-future day.
- `smoke-history.spec.ts` looked for a 2025-dated historical invoice on the first page of `/invoices`, which only works on a near-empty database. It now uses the new invoice reference search.

Gotcha: `pnpm db:migrate` does not read `.env`. Export it first (`set -a; . ./.env; set +a`) or migrations go to the default `sinkur` database.

## Baseline — `03e1540` (main `4a962c9` + roadmap), 2026-12-31

Environment: Linux x86_64 container, Node 22.23.5, pnpm 9.15.0, native PostgreSQL 16.15, isolated database `sinkur_dev`, fictional data only.

| Check | Command | Result |
| --- | --- | --- |
| Migrations 0000–0013 on empty database | `pnpm db:migrate` | Pass |
| Tenant bootstrap | `pnpm db:bootstrap` | Pass |
| TypeScript, all packages | `pnpm typecheck` | Pass |
| Domain unit tests | `pnpm --filter @sinkur/domain test` | 3/3 pass |
| API unit tests | `cd apps/api && npx vitest run test/unit` | 21/21 pass |
| API integration tests (API running) | `RUN_INTEGRATION_TESTS=1 DEV_TENANT_ID=<id> npx vitest run test/integration` | 24/24 pass |
| Web production build | `cd apps/web && npx next build` | Pass |
| Playwright `@smoke` against `next dev`, fresh tenant | `npx playwright test --grep @smoke` | 8/14 pass (see note 1) |
| Playwright `@smoke` against `next start`, onboarding complete | same | 13/14 pass (see note 2) |

Notes:

1. On a fresh tenant with `SINKUR_FIRST_RUN_WIZARD=1`, the home page redirects to `/setup` until onboarding is completed, so Today-based specs fail. Under `next dev`, file-upload specs also time out because the client component is not hydrated before Playwright interacts. Neither is an application defect in the production launcher, which uses `next build` + `next start`.
2. `smoke-today.spec.ts` used `getByRole("link", { name: "Today" })`, which also matched an agenda job named "Today test" created by the integration suite. Fixed with `exact: true` on the feature branch.
3. The MapLibre street tiles host is not reachable from the test container; the map canvas still renders.
