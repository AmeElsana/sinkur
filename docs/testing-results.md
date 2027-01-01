# Sinkur testing results

Each entry names the exact revision tested, the commands run and the outcome. Results are only claimed for what was actually run. Newest entries first.

## Contractor receipts and pilot recovery · 2027-01-01 UTC

Windows with synthetic data, 28 migrations and production web build. Receipt commit `43abc38` passed 199 checks. The subsequent pilot recovery changes passed workspace build and type checks, 37 domain, 44 API unit, 15 launcher, 73 API integration, 27 ordinary browser smoke, three preview browser scenarios on their disposable schemas and one separate first-run account test. The preview scenarios were skipped in the ordinary smoke run and executed by the API integration harness with their browser flags enabled.

The launcher drill verified an imported pending receipt in the JSON export before and after a same-installation restore, plus login, API, database, checksum and freshness probes. The API tests verified that snapshots cannot remove a posted deposit or undo a reversal. Live data, external identity recovery and independently reconciled bank records remain outside this drill.

## Combined 0.8.0 verification · 2027-01-01 UTC

Merged `f90903f` into the stabilization branch and retained both earlier test reports below. The production API and web builds passed at `7ddf3c5`. The only subsequent code change, `2e6c50d`, updated the launcher HTTP probe and its regression test. The complete suite ran on that revision in an isolated checkout using the Windows commands below.

| Check | Result |
| --- | --- |
| Workspace type check | Passed |
| Domain, API unit and launcher | 37, 44 and 15 passed |
| API integration | 64 passed across 28 files |
| Browser smoke | 25 passed, including Project inbox confirmation through job creation, customer display and reopening the linked job |
| First-run local accounts | 1 passed against a separate fresh installation |

The inbox cannot infer the property from a matching work order number. The integration test verifies a conflict both before and after a second unit is accepted. The Windows status process previously reported a healthy server but failed on exit. Five consecutive checks returned exit code zero with the new probe. Startup, automatic and manual backups and shutdown passed. These 186 tests used synthetic data. External provider gates remain open.

## Windows stabilization · 2027-01-01 UTC

Tested `e728dd6` on `stabilization/sinkur-implementation`, based on `cba96ee`. Windows, Node 24.14.0, pnpm 9.15.0 via Corepack, embedded PostgreSQL 16 and headless Chrome. All data and accounts were synthetic. The API and browser ran on loopback. Production email and payment credentials were absent.

| Check | Result |
| --- | --- |
| `corepack pnpm -r typecheck` and `corepack pnpm -r build` | Passed |
| `corepack pnpm --filter @sinkur/domain --filter @sinkur/launcher -r test` | 37 domain and 14 launcher tests passed |
| `corepack pnpm --filter @sinkur/api exec vitest run --exclude 'test/integration/**'` | 44 passed |
| `corepack pnpm --filter @sinkur/api exec vitest run test/integration --no-file-parallelism --testTimeout=30000` | 63 passed in 28 files |
| `corepack pnpm --filter @sinkur/web test:smoke` | 24 passed against the production web build |
| `corepack pnpm --filter @sinkur/web exec playwright test e2e/accounts.spec.ts` | 1 passed against a separate first-run installation. Covered owner setup, sign-in on the original host, technician password change, access limits and logout. |
| `node apps/launcher/bin/sinkur.mjs` with `start --background`, `status`, `backup`, `stop`, `status` | 24 migrations on a fresh database, responding web app, automatic and manual backups, clean stop. The migration from the previous 23-entry journal also passed during development. |

The integration run used a disposable tenant, in-memory credential store, fixture mail, disabled scheduler, membership and payment sandbox flags and a local test license server. The browser used the same tenant after integration. For the accounts test, `ACCOUNTS_BASE_URL` pointed to the second instance on 127.0.0.1.

- [Record review](../apps/api/test/integration/records-review.test.ts) verified three units under one work order, one scheduling task per unit, corrected revisions, dispatch through invoice issue on one unit and explicit selection for ambiguous historical billing. Existing incorrect links, if any, require manual review.
- [Recovery](../apps/api/test/integration/restore-gates.test.ts) restored an older snapshot over an existing business. Prior sessions expired, new access decisions survived, and an unmatched second sandbox receipt blocked collection until reconciliation.
- Critical findings 1 and 2 still require live identity and external processor sandbox evidence. A fresh installation lacks the previous database's current grants and settlement evidence. Live mailbox OAuth, signed installers, Task Scheduler registration, portable runtime download and macOS startup were outside this run.

## Pre-merge walkthrough fixes (2027-01-01)

A fresh install of the PR branch was run as a new customer: launcher on an empty data folder, as an unprivileged user. It went owner sign-up, setup, importing sample emails, confirming them, creating a job, then Today, Jobs and Customers. Fixes from that run:

- Confirmed work orders in the Project inbox can now become jobs. **Create job** pre-fills the customer (new or matched by email), the reference and the scope from the email. The job stays open unless the source says completed or canceled, and the service date is left empty unless someone enters one. It reuses the existing publish endpoint, so a job is created only once and a conflicting change is refused.
- The Today briefing says "No open jobs yet" on an empty workspace instead of "All open jobs have been scheduled".
- Creating the owner records a sign-in time.
- The launcher reports 0.8.0 and passes its version to the API for license renewals.
- The job page shows the customer's name, and the timeline says "Job created from imported work order" for open jobs.
- The run instructions include the web build step.

| Check | Result |
| --- | --- |
| Typecheck | Pass |
| Domain / API unit / launcher | 37/37, 43/43, 13/13 |
| Integration | 61/61. New: confirmed work order becomes an open job for a new customer, once; re-linking returns the same customer; a conflicting republish is refused. Owner sign-in time is set at creation. |
| Smoke | 23/23 |
| Walkthrough (fresh launcher install) | Email → confirmed work order → Create job → job WO-1024, open, customer Jamie Example → Today shows "1 job needs a visit time" |

## Phase 8: licensing and commercial accounts (2026-12-31)

| Check | Result |
| --- | --- |
| `pnpm -r typecheck` | Pass |
| Domain | 37/37 (adds trial, grace, lapse, seats, payload validation) |
| API unit / launcher | 43/43, 13/13 |
| Integration | 60/60. The new licensing suite (5 tests), with a stand-in license server, covers: trial on first look; trial ended with records still readable and writable; owner-only activation; garbage, tampered and other-installation keys refused; seat limit on adding and reactivating accounts; lapsed license still allows sign-in, reading and backups; refresh during connection drop and a 500 leaves the license unchanged; renewal when the server returns; refresh payload limited to license facts; PKCE sign-in, with redirect outside this computer, unknown provider, forged and reused state all refused; license absent from backups. |
| Smoke | 23/23 (adds the license page) |
| Build | Compiled, no warnings |
| Visual | License page in trial, warning banner on Jobs at 3 days left |

## Phase 7b: launcher, packaging, updates and LAN (2026-12-31)

| Check | Result |
| --- | --- |
| `pnpm typecheck` (now includes `@sinkur/launcher`) | Pass |
| Launcher unit tests | 13/13: backoff, data folders per OS, config defaults, LaunchAgent/systemd/Task Scheduler files with escaping, release verification (signed, tampered, extra file, wrong key, unsigned, swapped link), update success, automatic rollback, manual rollback, pruning, shipped-settings allowlist |
| Domain / API unit / integration / smoke | 33/33, 43/43, 55/55, 22/22 |
| Launcher end to end (Linux, unprivileged user, fresh data folder) | Refuses root. Creates PostgreSQL 16 cluster, applies 22 migrations, creates the business, starts API and web. All three listen on 127.0.0.1 only. Data folder 0700, secrets 0600. Sign-in required (development identity refused: 401). Automatic backup taken. API killed with SIGKILL came back in 2 s. `backup`, `stop`, `restore` (refused without `--yes`, then restored with a safety backup), `status`, `service show` all worked. |
| Legacy portable data folder | Adopted the old `database-password` and existing business unchanged |
| Packaging | Signed 0.7.0 release (21,045 entries, production dependencies only, offline install) installed to a fresh root and started |
| Updates | Tampered release refused (checksum). Unsigned refused. 0.7.0→0.7.1 updated after a pre-update backup. Broken 0.7.2 rolled back to 0.7.1 automatically (180 s before the fast-fail change). 0.7.1→0.7.0 manual rollback. 0.7.0→0.8.0 updated. Broken 0.8.1 rolled back in 23 s. |
| LAN (web via `server.mjs` on 0.0.0.0, reached at the container's address) | Refuses to start without local accounts (exit 2). Remote login refused while network access is off. Forged `X-Forwarded-For`/`x-sinkur-client-ip` ignored (first-owner setup still refused as remote). With network access on: unauthenticated page redirected to sign-in on the LAN host, remote sign-in 200, page with session 200, remote restore refused, cross-site login 403. |

## Phase 7a: accounts, roles, network access and backups (2026-12-31)

| Check | Result |
| --- | --- |
| Migrations 0020 (local_users, auth_sessions) and 0021 (security_settings, backup_runs) | Pass, additive only |
| `pnpm typecheck` | Pass |
| Domain unit tests | 33/33. Adds role presets, overrides, and the rule that an owner cannot lose user management. |
| API unit tests | 43/43 |
| API integration tests | 55/55. Adds `security-accounts.test.ts` (two throwaway businesses). See the list after this table. |
| Web production build | Pass |
| Playwright `@smoke` | 22/22. Adds `smoke-security.spec.ts`. |
| `e2e/accounts.spec.ts` | 1/1 against a second web instance in local-accounts mode on a throwaway business. Covers first owner, adding a technician, forced password change, field-only navigation, refused admin page and sign-out. |

`security-accounts.test.ts` covers:

- Exactly one owner under concurrent first-run setup. Setup is refused from another computer.
- Weak passwords are refused.
- Lock-out after 5 wrong passwords, then unlock.
- Unknown accounts get the same answer as wrong passwords.
- Presets: technician, accountant, and dispatcher with an added permission.
- An unauthorized employee is refused users, backups, records, numbering and security.
- Revoking a permission takes effect at once.
- A turned-off account is signed out.
- The last owner cannot be demoted or turned off.
- A session works only for its own business.
- Network requests are refused while network access is off. The development identity is never trusted over the network.
- Network access cannot be turned on remotely, and restores are local only.
- Backup then restore gives exact data back for that business only.
- Tampered and truncated files are rejected without changes. A backup from the wrong business is refused.
- The automatic pre-restore backup undoes a restore.
- API backup create/list/download; restore requires confirmation; path traversal is refused.

## Phase 6 — workforce and financial, 2026-12-31

| Check | Result |
| --- | --- |
| Migrations 0018 (numbering, directory, agreements, templates, threshold policy; imported invoices keep their numbers) and 0019 (agreement-billed invoices widen the job-or-import rule) | Pass |
| `pnpm typecheck` | Pass |
| Domain unit tests | 30/30 (adds number formatting, manual number validation, $349.99/$350.00/$350.01, partial invoices, warn/off modes, schedule clamping and bounds) |
| API unit tests | 43/43 |
| API integration tests | 48/48. Adds `workforce-financial.test.ts`, run in a throwaway tenant: 12 invoices finalized concurrently get distinct gapless numbers with a configured prefix/start/padding; a manual number is kept; a hand-typed number that collides with the sequence is skipped; re-finalize refused without burning a number; previews do not consume numbers; threshold at $349.99/$350.00/$350.01 (200/200/409); partial invoices $200 + $200 held under "require", allowed with a warning under "warn" and the held attempt consumed no number; directory validation, filters, history and crew suggestions; agreements dry run, create, idempotent rerun, pause; templates with a single default, optimistic locking, preview; role checks (dispatcher cannot change numbering, policy, templates or the directory). |
| Web production build | Pass, no warnings |
| Playwright `@smoke` | 21/21 (adds `smoke-workforce.spec.ts`) |
| Visual check | Draft invoice controls and print view reviewed. |

## Phase 5 — operations, 2026-12-31

| Check | Result |
| --- | --- |
| Migration 0017 (tasks, appointments, saved_views, user_preferences, job priority and dates) | Pass |
| `pnpm typecheck` | Pass |
| Domain unit tests | 23/23 (adds Today presets, layout repair, task ordering) |
| API unit tests | 43/43 (adds content-fingerprint tests) |
| API integration tests | 43/43. Adds `operations.test.ts`: one scheduling task per accepted work order, never recreated after completion through undo/re-accept and a full-history re-sync; completed tasks listed below open; technician task restrictions; two appointments on one job with an overlap warning, job status unchanged, invalid range refused, cancel; job board search and current/historical filters; saved views (unknown filter keys dropped); Today preferences (reorder, hide, dismiss, reset); Property Book with two units of one building kept separate; job workspace. |
| Web production build | Pass, no warnings |
| Playwright `@smoke` | 20/20 (adds `smoke-operations.spec.ts`: tasks, job views, calendar, Property Book, Today customizer) |
| Visual check | Today, Jobs board, calendar, Property Book and job workspace screenshots reviewed; fixed card padding, briefing dismiss contrast, address casing, panel headings, calendar time zone and duplicate building units. |

**Bug found and fixed while testing:** two different people sending the same wording (no work order number, invoice number or attachment) were collapsed into one duplicate, which hid the second request. The content fingerprint now includes the requesting party when there is no strong identifier.

## Phases 3–4 — extraction and review, 2026-12-31

| Check | Result |
| --- | --- |
| Migration 0016 (`extracted_records`, `extraction_rules`, property unit keys) | Pass |
| `pnpm typecheck` | Pass |
| Domain unit tests | 20/20 pass. Covers date and money parsing; address and unit normalization; two apartments never merged; building-only addresses left uncertain; property management work order; homeowner request; forwarded duplicate (forward date not used as the order date); emergency; invoice with missing fields; NTE vs invoice total; NTE-only email gives no amount; requested vs completed; five ambiguous payment phrasings give no payment; clear remittance; personal and marketing filters; two jobs at one property; scope fallback. |
| API unit tests | 40/40 pass |
| API integration tests | 39/39 pass. Adds `records-review.test.ts`, which runs synthetic email through sync into records: a generated PDF work order; the same Message-ID in two inboxes; a forwarded copy collapsed as a duplicate; a revised work order linked as revision 2; a different unit kept separate and refused for merge; accept creating customer, unit property and unscheduled job; double accept refused; a completed job not reopened by a later email (conflict shown); a manual correction surviving a full-history re-sync; optimistic-lock conflict; reopen, reject and restore; a remembered domain rule applied to pending records; bulk accept refusing an invoice; technician denied. |
| Web production build | Pass |
| Playwright `@smoke` | 17/17 pass (adds `smoke-record-review.spec.ts`) |

## Phase 2 — email connection and sync, 2026-12-31

| Check | Result |
| --- | --- |
| Migration 0015 (`mail_accounts`, `mail_sync_runs`, message account/duplicate columns) | Pass |
| `pnpm typecheck` | Pass |
| API unit tests | 40/40 pass. Adds the Gmail and Graph adapters against synthetic API responses (paging, spam/promotions exclusion, 401/429/quota-403 mapping, Retry-After, history and delta expiry, continuation-host guard), PKCE/state handling, invalid_grant → reconnect, history stage rules, backoff, loopback-redirect guard, encrypted credential file round trip, and reset of unreadable checkpoints. |
| API integration tests | 36/36 pass. Adds the engine against the real database (progressive history, interrupted import resume, restart lease recovery, expired sign-in, rate limit, same email in two inboxes, new mail after import) and the HTTP lifecycle (connect, sync, pause, resume, disconnect, role checks, input validation). |
| Web production build | Pass |
| Playwright `@smoke` | 16/16 pass (adds `smoke-email-accounts.spec.ts`) |
| Scheduler soak (35 s with the API running) | No server errors; no active accounts in an error state |

Defects found and fixed during this phase:

- The API crashed at startup because a shutdown hook was registered after `listen()`. The scheduler now stops on SIGINT/SIGTERM.
- Synthetic accounts left behind by the engine test carried fake checkpoint tokens, so the live scheduler failed on them repeatedly. The fixture and IMAP adapters now treat any unreadable token as an expired checkpoint, so tracking restarts. The test also disconnects its accounts afterwards.

Not verified: live Gmail, Microsoft 365 or IMAP servers. No credentials were available, and live accounts are out of scope without authorization.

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
