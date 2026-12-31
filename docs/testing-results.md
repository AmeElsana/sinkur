# Sinkur testing results

Each entry names the exact revision tested, the commands run and the outcome. Results are only claimed for what was actually run. Newest entries first.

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
