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
## Local client installation — Project inbox

Install Docker Desktop (with Docker Compose), extract this source package, and run from the repository directory:

```sh
docker compose -f docker-compose.local.yml up --build
```

On Windows, you can also double-click `Start-Sinkur.cmd`. On macOS/Linux, run `./start-sinkur.sh`. The launchers wait for the app and open the first-run **Setup wizard** at http://localhost:3000/setup. Choose exported emails or a read-only IMAP mailbox, review the proposed clients, then import selected people into the existing customer directory. Finish setup to open the existing dashboard. The Project inbox keeps imported work orders, receipts, and progress updates together; reopen the wizard using Import clients from email. The first start downloads dependencies and initializes a persistent PostgreSQL database; future starts reuse it. Stop with Ctrl+C when running in the foreground (or `docker compose -f docker-compose.local.yml down`); do not use `down -v` unless you intend to delete all local data. This is a single-machine, trusted-user installation, not an internet-facing deployment. The web port is bound to loopback and the API is not exposed. Back up the database volume before upgrades.

- Export work-order emails as .eml and import them, including multiple files at once. Alternatively, paste the email text or upload a text-based PDF receipt or .txt/.csv file.
- Review the suggested type, work-order/project reference, receipt amount, currency and progress; confirm or correct before it enters the project and receipt lists. Receipts are expenses, not customer payments.
- Group related messages and receipts using the same work-order number. Confirm status updates to change the displayed project progress. Unmatched receipts remain in the register.
- Exact imported documents are deduplicated by content; unsupported/scanned attachments appear for manual review. Current extraction recognizes explicit labels and text; it does not perform OCR, guess amounts, or run AI on private email.
- Optional direct email sync: set the `SINKUR_IMAP_*` environment values in a private root `.env` file (see .env.example). Use a dedicated folder or account and a provider-supported app password. **Sync inbox** reads the latest 50 messages without marking them read, and skips oversized messages. No mail is sent or modified. OAuth-only providers require a separate integration. No credentials are needed for manual import. The wizard also supports one-time IMAP credentials without saving the password. Docker Desktop must already be installed and running; the ZIP itself does not execute automatically on extraction.
- Native development mode: install Poppler (`pdftotext` on PATH) for PDF extraction and use the existing setup. No external AI API key required.

Sample synthetic work-order emails and receipts are in `examples/email-workspace/`.
