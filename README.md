# Sinkur

Product specs live in [`docs/`](docs/). Implementation follows [`docs/designs/sinkur-mvp-v1.md`](docs/designs/sinkur-mvp-v1.md) (Approved).

## Phase 0 (local)

1. Copy `.env.example` to `.env` and set `TENANT_BOOTSTRAP_SECRET`.
2. Start Postgres: `docker compose up -d` **or** native PostgreSQL 16 (create role/db once — see below)
3. Install: `npx pnpm install` (or enable Corepack `pnpm`)
4. **Windows native PG only:** with the password you set for `postgres` during install:
   ```powershell
   $env:PGPASSWORD = 'YOUR_POSTGRES_PASSWORD'
   & "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h localhost -f scripts/create-sinkur-db.sql
   ```
5. Migrate: `pnpm db:migrate`
6. Bootstrap pilot tenant: `pnpm db:bootstrap` (set `BOOTSTRAP_ADMIN_CLERK_USER_ID` as needed)
7. API: `pnpm dev:api` → `GET http://localhost:3001/health`
8. Web stub: `pnpm dev:web` → http://localhost:3000

Set `DEV_TENANT_ID` to your pilot tenant UUID (from `pnpm db:bootstrap`).

### Phase 1–2 (pilot loop)

- API: customers, jobs, schedule, transitions, timeline, estimates, invoices under `/v1/tenants/{tenantId}/...`
- **Dev auth:** headers `x-clerk-user-id` and optional `x-role` (until Clerk is wired)
- Web loads repo-root `.env` for `DEV_TENANT_ID` (see `apps/web/next.config.ts`)
- Run integration tests (API must be up):
  ```powershell
  $env:RUN_INTEGRATION_TESTS = "1"
  $env:DEV_TENANT_ID = "<uuid-from-bootstrap>"
  pnpm --filter @sinkur/api test
  ```
  Covers scenario 2 (through complete), scenario 2 billing (invoice + duplicate draft), scenario 1 estimate path, **today workspace**, search, and closure findings **1–2** when sandbox flags are enabled on the API process:

  Set `ALLOW_MEMBERSHIP_SANDBOX=1` and `ALLOW_PAYMENT_SANDBOX_SEED=1` in `.env` (API loads via `tsx --env-file`) so closure tests 1–2 can grant probe users and seed orphan settlements.

### Phase 2b–5 (MVP pilot)

- **2b:** `membership_revocations` gate; closure tests 1–2.
- **3:** Cash on `/invoices/{id}`, `POST .../payments`, reconcile UI when `DEV_ALLOW_RECONCILE_UI=1`; Stripe PaymentIntents + dev webhook when keys set.
- **4:** `GET .../search` and queue search box (customer `tsvector`).
- **5:** Evidence for findings 1, 2, 3, 7, 17 in [docs/37-finding-closure-register.md](docs/37-finding-closure-register.md).

Field technicians: `/my-jobs` → `/jobs/{id}?view=field` (limited transitions).

### CRM essentials (approved [docs/designs/crm-essentials-v1.md](docs/designs/crm-essentials-v1.md))

- `/customers` directory (search + pagination), edit customer, add property, notes on timeline
- `/invoices` index with status filter
- `/estimates/{id}` draft → send → approve (opens job)
- Follow-on job from completed job (`predecessorJobId`)
- List APIs support `cursor` + `limit` on customers, jobs, invoices

After pull: `pnpm db:migrate` (includes `0005_crm_essentials` for `estimates.linked_job_id`).

### Today dashboard (approved [docs/designs/today-dashboard-v1.md](docs/designs/today-dashboard-v1.md))

- Office home **`/`** → agenda, follow-ups, workload chart, MapLibre dispatch map (see [session summary](docs/2026-12-02-session-summary.md)).
- API: `GET /v1/tenants/{tenantId}/today`; schedule accepts optional `scheduledAt` on jobs.
- Optional `OPENAI_API_KEY` for a one-line briefing on the home page.

### Playwright smoke (approved [docs/designs/playwright-smoke-v1.md](docs/designs/playwright-smoke-v1.md))

Requires **API + web** running and `DEV_TENANT_ID` in `.env`.

```powershell
pnpm install
cd apps/web; npx playwright install chromium
pnpm test:smoke
```

Covers Today, queue, customers, and invoices (`@smoke` tag). Add or update specs in the same change set as new web features.

OpenAPI: [`packages/contracts/openapi/v1.yaml`](packages/contracts/openapi/v1.yaml)
## Local client installation

Read [START-HERE.md](START-HERE.md). Extract the repository and double-click Start-Sinkur.cmd (64-bit Windows) or Start-Sinkur.command (macOS), or run ./start-sinkur.sh (Linux/macOS). The portable launcher downloads and verifies a pinned Node runtime, installs locked dependencies, prepares a user-local PostgreSQL database and opens the first-run wizard. No Docker Desktop is required. The first run needs network access and may take several minutes. The app listens only on loopback, and local data persists in the OS user data directory.

The setup wizard imports exported emails or read-only IMAP batches (50, 100 or 250, with an optional older-than date). Review clients, then reviewed work orders and opening invoice snapshots in the native Jobs and Invoices directories. Confirm source references and amounts; unresolved details remain in Project inbox. A source without a real job produces no fake job. Prior settlements are opening facts, not new payments. USD opening invoices only. Vendor receipts stay separate.

Optional Docker installation: `docker compose -f docker-compose.local.yml up --build`. Existing Docker users should continue with their Docker volume; portable installation uses separate storage. Optional configured IMAP variables are described in .env.example. See docs/designs/historical-email-migration-v1.md for the migration behavior and limitations.

## Mailbox intelligence and operations
The setup wizard now includes whole-company mailbox reconstruction as the primary email workflow. See [START-HERE.md](START-HERE.md) and the mailbox-intelligence design. Use read-only IMAP across supported folders or a streamed MBOX archive to generate an evidenced work list even without formal work-order labels, then review/publish to native Jobs. Existing invoice/receipt document review remains available. Office navigation also includes revenue recovery, dispatch assistant and actual job profitability; Field copilot supports local service documentation and reviewed billing drafts.
