# Sinkur development handoff

Read this first when resuming work with no prior context.

## Where things stand

- **Branch:** `feature/sinkur-implementation`, based on main `4a962c9` plus the roadmap commit `03e1540`.
- **Latest verified checkpoint:** see the newest entry in [testing-results.md](testing-results.md).
- **Status by feature:** [implementation-status.md](implementation-status.md).
- **Plan:** [designs/sinkur-development-roadmap.md](designs/sinkur-development-roadmap.md).
- **GitHub push access:** as of 2026-12-31 the development session could read `AmeElsana/sinkur` but pushes were refused (the Claude GitHub App is not installed for the repository, or the connected account lacks write access). Commits are kept locally and exported as a Git bundle until pushing works. Check `git log origin/feature/sinkur-implementation` before assuming anything is published.

## Environment

- Node 22+, pnpm 9.15 (`corepack enable` or `npx pnpm`), PostgreSQL 16.
- Linux/macOS dev database:

```bash
sudo -u postgres psql -c "CREATE ROLE sinkur LOGIN PASSWORD 'sinkur' CREATEDB;" -c "CREATE DATABASE sinkur_dev OWNER sinkur;"
```

- Copy `.env.example` to `.env`, then set `DATABASE_URL=postgresql://sinkur:sinkur@localhost:5432/sinkur_dev`, a non-default `TENANT_BOOTSTRAP_SECRET`, and `SINKUR_FIRST_RUN_WIZARD=1` to enable local-only setup actions. Never commit `.env`.

```bash
pnpm install --frozen-lockfile
set -a; . ./.env; set +a   # db:migrate does not read .env by itself
pnpm db:migrate
pnpm db:bootstrap        # prints {"tenantId": ...}; put it in DEV_TENANT_ID in .env
pnpm --filter @sinkur/api start
cd apps/web && npx next build && npx next start --hostname 127.0.0.1 --port 3000
```

End users start with `Start-Sinkur.cmd` / `Start-Sinkur.command` / `start-sinkur.sh` (see `START-HERE.md`), which runs an embedded PostgreSQL in the user data directory.

## Mail sync in development

- `SINKUR_ENABLE_FIXTURE_MAIL=1 SINKUR_MAIL_FIXTURE_DIR=<dir>` enables synthetic mailboxes (`<dir>/<address>/*.eml`).
- `SINKUR_CREDENTIAL_STORE=file|memory` and `SINKUR_DATA_DIR=<dir>` keep test credentials out of the real keychain.
- `SINKUR_MAIL_SCHEDULER=0` disables background sync; `SINKUR_MAIL_TICK_MS` changes the tick (default 30 s).
- The integration suite needs `SINKUR_MAIL_FIXTURE_DIR` exported in the test shell, with the same value the API uses.
- OAuth client registration: `docs/oauth-setup.md`.

## Testing

```bash
pnpm typecheck
pnpm --filter @sinkur/domain test
cd apps/api && npx vitest run test/unit
RUN_INTEGRATION_TESTS=1 DEV_TENANT_ID=<id> npx vitest run test/integration   # API must be running
cd apps/web && npx next build
cd apps/web && npx playwright test --grep @smoke                            # API + web (node server.mjs) running
pnpm --filter @sinkur/launcher test
ACCOUNTS_BASE_URL=http://localhost:3100 npx playwright test e2e/accounts.spec.ts   # web in SINKUR_AUTH_MODE=local on a business with no accounts
```

Running Sinkur the way customers do: see [deployment.md](deployment.md). The easiest way is `./Start-Sinkur.command` (macOS), `Start-Sinkur.cmd` (Windows) or `./start-sinkur.sh` (Linux), which fetch a checked Node and pnpm, install, build and start. With your own pnpm 9.15: `pnpm install && pnpm --filter @sinkur/web build && pnpm sinkur start --open`. On a Mac where Corepack offers a different pnpm, use `npm install -g pnpm@9.15.0` instead. The launcher refuses to run as root; in a root-only container run it as an unprivileged user (for example `setpriv --reuid=65534 --regid=65534 --clear-groups`).

Run Playwright smoke tests against the production build (`node apps/web/server.mjs`), not `next dev`: file-upload specs race hydration in dev mode. A fresh tenant redirects `/` to `/setup` until onboarding is finished.

## Next action

All eight roadmap phases are implemented in the app. What remains needs decisions or accounts the development session does not have:

1. Push access to `AmeElsana/sinkur` (install the Claude GitHub App or grant write access), then open a PR from `feature/sinkur-implementation`.
2. Register Google and Microsoft OAuth clients for mail ([oauth-setup.md](oauth-setup.md)).
3. Build the hosted account portal and license server against the API described in [deployment.md](deployment.md#licensing-and-sinkur-accounts). Generate the license and release signing keys and store them offline.
4. Native installers and code signing (an Apple Developer ID and a Windows certificate), built on Windows and macOS machines.
5. Pilot with A & B Decorating on a copy of their real mail, once authorized.

Integration tests for licensing need `SINKUR_TEST_LICENSE_KEY` (a throwaway Ed25519 private key). The API must run with the matching `SINKUR_LICENSE_PUBLIC_KEY` and `SINKUR_LICENSE_SERVER=http://127.0.0.1:4399`. Without them, the licensing suite is skipped.
