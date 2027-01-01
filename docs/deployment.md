# Installing, running and updating Sinkur

Sinkur runs on one computer in the office. It has its own database and keeps every record on that computer. Other office computers can connect over the local network only when the owner turns that on. Nothing in this guide publishes a release or sets up hosted infrastructure.

## Ways to run it

| How | Who it is for | Command |
| --- | --- | --- |
| Portable start from a source folder | Pilots and evaluators | Double-click `Start-Sinkur.cmd` (Windows) or `Start-Sinkur.command` (macOS), or run `./start-sinkur.sh` (Linux) |
| From a checkout with your own pnpm 9.15 | Engineers trying the customer setup | `pnpm install && pnpm --filter @sinkur/web build && pnpm sinkur start --open` |
| Installed release | Customers | `sinkur start --open` (the installer adds a shortcut) |
| Development | Engineers | `pnpm dev:api`, `pnpm dev:web` with your own PostgreSQL. See `START-HERE.md`. |

### Portable start

The start scripts do the following:

1. Download a private Node.js runtime, check its published SHA-256, and fetch pnpm.
2. Install dependencies, and rebuild the web app when the sources changed.
3. Hand over to the Sinkur launcher (`apps/launcher`).

Data folders created by the earlier portable launcher are adopted unchanged: the same database, password and business.

Since Phase 7, everyone signs in with a local account. On the first start the browser shows **Create the owner account**.

### The launcher

`sinkur start` does the following:

1. Starts Sinkur's own PostgreSQL 16 (the `embedded-postgres` package; no separate database install). It listens on 127.0.0.1 only.
2. Applies pending database migrations. Migration 0023 replaces the work order index to allow separate jobs per property. Once a reference spans several units, older versions can associate records with the wrong unit. Keep a pre-update backup and use a version with unit-aware matching.
3. Creates the business on first run.
4. Starts the background service (API) and the web app. Each is restarted if it stops, with backoff from 1 to 30 seconds.
5. Takes a backup once a day and keeps the last 14.

| Command | What it does |
| --- | --- |
| `sinkur start [--background] [--open]` | Start in this window, or in the background; optionally open the browser |
| `sinkur stop` | Stop the database, API and web app in order |
| `sinkur status` | Report the running version, address and data folder |
| `sinkur backup` | Save a backup now |
| `sinkur restore <file> --yes` | Replace this computer's data with a backup. A safety backup of the current data is taken first. |
| `sinkur service install\|uninstall\|show` | Start automatically when the user signs in |
| `sinkur update <release folder>` | Install a signed release, and go back automatically if it does not start |
| `sinkur rollback` | Go back to the previous version |

The launcher refuses to run as root or administrator, and so does PostgreSQL.

### Where data lives

| Platform | Folder |
| --- | --- |
| Windows | `%APPDATA%\Sinkur` for the direct launcher, `%LOCALAPPDATA%\Sinkur` for the portable start script |
| macOS | `~/Library/Application Support/Sinkur` |
| Linux | `~/.local/share/sinkur` (or `$XDG_DATA_HOME/sinkur`) |

Set `SINKUR_DATA_DIR` to use another folder.

The folder holds the following, readable only by the user (folders 0700, files 0600):

- `postgres/`: the database
- `backups/`
- `logs/` (`api.log`, `web.log`, `postgres.log`, `launcher.log`)
- `credentials/`: encrypted mailbox tokens, where no OS keychain is available
- `config.json`
- `db-secret`

### Ports

By default: web 4300, API 4310, database 4320. All three bind to 127.0.0.1. Change them in `config.json`.

## Accounts and roles

The first person creates the **owner** account on the sign-in screen. This works only on the computer Sinkur runs on, and only while no account exists.

The owner adds people under **Settings → Users and roles** with a temporary password. Each person replaces it at their first sign-in.

Roles are presets, which can be adjusted per person:

| Role | Can |
| --- | --- |
| Owner | Everything, including users and backups. Cannot be locked out of user management. |
| Office manager | Office pages, review, scheduling, finalizing invoices, business settings |
| Dispatcher | Office pages, review, scheduling |
| Technician | Their own assigned jobs |
| Accountant | Office pages (read), finalizing invoices, recording payments |

Session and account rules:

- Sessions last 14 days and end after 12 hours without use.
- Five wrong passwords lock an account for 15 minutes.
- Turning an account off, or resetting its password, signs it out everywhere.
- The last active owner cannot be demoted or turned off.

## Network (LAN) access

Network access is off by default. To let other office computers connect:

1. On the Sinkur computer, open **Settings → Security and backups**.
2. Turn on **Allow other computers on my network to sign in**. This is refused from other computers, and refused unless local accounts are required.
3. Restart Sinkur (`sinkur stop`, then `sinkur start`). The web app then listens on the network (`0.0.0.0:4300`). The API and database stay on 127.0.0.1.
4. Other computers open `http://<sinkur-computer-name>:4300` and sign in.

How requests from other computers are handled:

- Every request from another computer needs a signed-in account. The development identity header is never accepted from the network.
- Restores and turning network access on or off work only on the Sinkur computer.

Security notes:

- The web app must run through `apps/web/server.mjs`, which the launcher always uses. That server takes the client address from the socket and discards any address the browser claims. Do not expose `next start` directly.
- Traffic on the LAN is plain HTTP. For networks you do not control, put Sinkur behind a TLS reverse proxy and set `SINKUR_COOKIE_SECURE=1`. Built-in TLS is not part of this phase.

## Backups and moving to a new computer

A backup is a gzip-compressed, checksummed file (`*.sinkurbackup`).

It holds:

- one business's records
- user accounts (with password hashes)
- settings

It does not hold:

- sessions
- mailbox passwords or tokens, which never enter the database

After restoring on another computer, reconnect mailboxes under **Email accounts**. Sinkur marks them "Reconnect needed".

The restore command checks file integrity and migration compatibility before replacing business records in a transaction. The Settings page accepts only the current business's backups.

When restoring over an existing business, Sinkur saves a safety backup and signs everyone out. Current accounts, passwords, permissions, revocations and network settings stay in place. A first restore of that business on a different installation imports the access state in the backup. Review access before sharing the installation. Reconcile external receipts before collecting payments. The local sandbox rehearsal alone cannot verify external settlement history.

To move to a new computer:

1. `sinkur backup` on the old computer.
2. Copy the file across.
3. Install Sinkur on the new computer, then `sinkur restore <file> --yes`.

## Background start

`sinkur service install` writes and enables the right entry for the platform:

| Platform | Entry |
| --- | --- |
| macOS | LaunchAgent `~/Library/LaunchAgents/app.sinkur.local.plist` (at login, restarted on failure) |
| Windows | Task Scheduler task "Sinkur" (at logon, hidden, least privilege, restarted on failure) |
| Linux | systemd user unit `~/.config/systemd/user/sinkur.service` |

The entry runs the install's `sinkur.mjs` shim, which always starts the version `current.json` names, so it survives updates. `sinkur service show` prints the file without installing it.

## Updates and rollback

Installed layout:

```
<install root>/
  current.json            {"version": "0.8.0", "previous": "0.7.0"}
  sinkur.mjs, sinkur.cmd  shims that run the current version
  versions/0.8.0/         one complete copy per version
  versions/0.7.0/
```

`sinkur update <release folder>` does the following:

1. Checks every file and link against `release.json`, and the Ed25519 signature against the release public key. The key is built into the installed copy, or set with `SINKUR_RELEASE_PUBLIC_KEY`.
2. Refuses tampered, unlisted, unsafe-link or unsigned releases. `--allow-unsigned` exists for development only.
3. Copies the release next to the current version.
4. Takes a backup.
5. Stops Sinkur, switches `current.json`, and starts the new version.
6. If the new version does not report healthy, switches back and starts the previous version. Migrations are backward-compatible, so the previous version runs on the same data.
7. After a successful update, keeps only the current and previous versions.

### Building a release

```bash
pnpm --filter @sinkur/web build
```

```bash
pnpm package:release -- --out dist/release --version 0.8.0 --sign-key /secure/release.pem --public-key release.pub --build-env publisher.env
```

The release contains:

- the app sources, run through tsx as in development
- the production web build
- production dependencies only, installed offline from the local pnpm store
- `release.json`

`--build-env` ships publisher settings such as the OAuth client IDs. Only known `SINKUR_*` settings are read from it.

`--install <root>` lays out a fresh installation from the release. Installers use this step.

The release signing key is an Ed25519 key, for example `openssl genpkey -algorithm ed25519`. Generate it and keep it offline. It must never be committed. Only the public key ships.

## Windows and macOS installers

Status: **partial, externally blocked**.

| Piece | State |
| --- | --- |
| Launcher, background start entries, data folders, update/rollback | Implemented. Platform-specific parts are covered by unit tests. Run end to end on Linux only. |
| Bundled Node runtime | `package.ts --node <node binary>` copies one into `runtime/`. The portable start scripts already fetch a checksum-verified runtime. |
| Per-platform database binaries | Provided by `@embedded-postgres/<os>-<cpu>`. A release must be built on, or configured for, the target OS and CPU. |
| Native installer (`.msi`/MSIX for Windows, signed `.dmg`/`.pkg` for macOS) | Not built. Needs a Windows code-signing certificate, and an Apple Developer ID with notarization, owned by the business. These are paid registrations that need explicit authorization. It also needs a build machine for each OS. |
| Publishing releases, update feed | Not done. A publishing decision. |

## Offline behavior

Sinkur needs no internet connection to start or to work:

- The database, API and web app run locally.
- The installed copy was verified starting and serving with no network settings in its environment.
- Mail sync retries with backoff and shows "Reconnect needed" when credentials expire (Phase 2 tests).
- Licensing never needs the internet to keep working. A license is a signed key checked on this computer. Renewal checks run at most daily, in the background. When the license server cannot be reached, nothing changes.

## Licensing and Sinkur accounts

A new installation starts a 30-day trial: 5 accounts, every feature. After that, the business needs a license. A license is a key signed with the publisher's Ed25519 key, holding:

- the plan
- the number of seats
- the included features
- an end date and a grace period (14 days by default)
- optionally, the installation it is tied to

The owner activates under **Settings → License** in one of two ways:

- Paste the key from the receipt.
- **Sign in with Google, Microsoft or email.** This opens the publisher's account portal (`SINKUR_LICENSE_SERVER`). After sign-in, Sinkur exchanges a one-time code (PKCE) for this installation's license.

What the license controls, and what it never does:

| When the license is... | People can... |
| --- | --- |
| Trial, active, or in its grace period | Do everything their plan includes |
| Trial ended or license ended | Still sign in, open, change, print, export and back up every record. Only adding accounts, turning an account back on, and turning on network access wait for a license. |
| Unreachable (license server down, offline) | Exactly what they could before. The error is shown on the License page. |

The commercial account is separate from business data:

- The Sinkur account (the email the license was bought with) has nothing to do with the local sign-in accounts. It is never used to sign in to records.
- The license lives in its own table, which backups leave out. Restoring a backup never changes the license.
- Renewal sends only four things: the license id, a random installation id, the app version and the number of active accounts.

Publisher settings, set in the `--build-env` file:

- `SINKUR_LICENSE_PUBLIC_KEY`: the PEM public key. Without it, licenses cannot be checked and the License page says so.
- `SINKUR_LICENSE_SERVER`: optional. Without it, only pasted keys work.

Issuing keys offline:

```bash
pnpm --filter @sinkur/api exec tsx scripts/issue-license.ts --key /secure/license.pem --email buyer@example.com --plan starter --seats 5 --expires 2027-12-31
```

The publisher's account portal and license server are **not part of this repository**. They are hosted services that need a publishing decision. The API they must provide is documented in `apps/api/src/lib/license.ts`:

- `POST /api/v1/licenses/activate` takes `{code, codeVerifier, redirectUri, installationId, version, seatsInUse}` and returns `{token}`.
- `POST /api/v1/licenses/refresh` takes `{licenseId, installationId, version, seatsInUse}` and returns `{token}`.
- `GET /oauth/authorize` is the sign-in page, with PKCE. It runs the Google and Microsoft sign-in itself.

The integration tests run a stand-in for both endpoints.

## Email sign-in

Connecting Gmail or Outlook needs OAuth clients that the Sinkur publisher registers. See [oauth-setup.md](oauth-setup.md). IMAP with an app password and file import work without registration.

## Known limits

- `embedded-postgres` publishes every build with a `-beta` tag. Version 16.16.0-beta.19 is pinned, and its data folders are standard PostgreSQL 16 data.
- The API and launcher run TypeScript through tsx at runtime. That is simple and matches development, but it starts more slowly than compiled JavaScript.
- A release is about 800 MB. Next.js standalone output and pruning dependencies can shrink it later.
- Next.js rewrites loopback addresses to `localhost` in redirects. Sign-in therefore settles on `http://localhost:<port>`, which is the address the launcher opens.
