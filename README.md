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

### Phase 1 (in progress)

- API: customers, jobs, schedule, transitions, timeline under `/v1/tenants/{tenantId}/...`
- **Dev auth:** headers `x-clerk-user-id` and optional `x-role` (until Clerk is wired)
- Run scenario integration test (API must be up):  
  `RUN_INTEGRATION_TESTS=1 DEV_TENANT_ID=<uuid> pnpm --filter @sinkur/api test`

OpenAPI: [`packages/contracts/openapi/v1.yaml`](packages/contracts/openapi/v1.yaml)