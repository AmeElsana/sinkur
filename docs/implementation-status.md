# Sinkur implementation status

Tracks what is implemented, verified and outstanding against [the development roadmap](designs/sinkur-development-roadmap.md). Status words:

- **Verified**: implemented and covered by tests that were run and passed at the named revision.
- **Implemented**: code exists and type-checks, but has only partial automated coverage.
- **Partial**: some of the requirement is implemented; the gap is listed.
- **Blocked**: depends on something outside the repository (credentials, accounts, signing keys, hardware).
- **Not started**.

Branch: `feature/sinkur-implementation`. See [testing-results.md](testing-results.md) for evidence and [development-handoff.md](development-handoff.md) to resume.

## Recovery

| Item | Status | Notes |
| --- | --- | --- |
| Remote main `4a962c9` and roadmap `03e1540` | Verified | Fetched with full history; roadmap fast-forwarded into the feature branch. |
| Local checkpoints `5600c43`, `3994cf8`, `a79eca3` | Not recoverable | Absent from every remote branch, tag and pull request ref, and GitHub's commit API returns 422 for all three. Their features are re-implemented from the roadmap. |

## Phases

| Phase | Status | Summary |
| --- | --- | --- |
| 1. Onboarding and navigation | Verified | Business profile (multiple trades, team size, optional contact details) as setup step one; email optional with "Skip email for now and open dashboard"; editable at Settings → Business profile; Needs review page; conditional Today notice with urgent count; navigation grouped into Office / Email & imports / Insights / Field / Settings; advanced import (`/setup?import=…`) preserved; invoice reference search. |
| 2. Email connection and sync | Implemented; live Google/Microsoft sign-in externally blocked | Account registry (multiple accounts, Gmail / Microsoft Graph / IMAP / synthetic); read-only PKCE loopback OAuth with refresh and rotation; refresh tokens and IMAP passwords in the OS credential store; five-minute background scheduler with leases (restart-safe), exponential backoff, Retry-After handling; per-page checkpoints; progressive history 7 → 30 → 90 days, then all history on request; cross-inbox de-duplication; Sync now / pause / resume / disconnect / reconnect; last-sync indicator on Today and in Settings → Email accounts. Gmail and Graph adapters are verified against synthetic API responses only. Live use needs the publisher-registered OAuth clients described in `docs/oauth-setup.md`. |
| 3. Email and document intelligence | Implemented (partial: no OCR) | Deterministic extraction from plain text, HTML, forwards, threads, PDF (Poppler or bundled PDF.js), Word .docx (built-in ZIP reader), EML and MBOX. Extracts work order numbers, original and requested completion dates (kept separate), scope, priority/emergency, US addresses with building and unit keys, tenants, property managers, customers, vendors, scheduling requests, estimates, proposals, invoices, receipts and confirmed payments, each with confidence and evidence. Safety rules are enforced and unit-tested. Personal and marketing mail is filtered. Duplicates (same content) and revisions (same work order, changed content) are linked; trade dictionary from the business profile catalog; remembered sender rules. **Gap:** images and scanned PDFs are kept for manual review because no OCR engine is bundled (adding one needs a native or WASM dependency decision). Older .doc files are also manual. |
| 4. Review and correction engine | Implemented | Prioritized Needs review queue (emergencies first) with a record page showing evidence, confidence and source email; inline corrections with optimistic locking (manual values always win and survive re-sync); full history in the timeline; accept (customer by choice / rule / exact email / new; property by exact unit key; job by explicit link, earlier revision, matching work order, or new); reject, restore, undo accept; merge (refused across different units), split for another unit, move correspondence; "remember" sender rules applied to pending records; safe bulk accept (plain requests only, no money, warnings or revisions); status conflicts shown but never applied; daily 24-hour summary. Accepting never changes a job's status, so historical sync cannot reopen closed jobs. |
| 5. Operations | Implemented | Modular Today (per-person order and visibility, trade presets from the business profile, briefing dismissible per day); persistent tasks (open first by due date, completed below, idempotent source keys so sync never recreates a completed task, technicians tick off only their own); calendar week view with multiple appointments per job, technician overlap warnings, no automatic job status change; Jobs in list, tile and Kanban layouts with current/historical/all, priority, status and text filters, and saved filters per person; job workspace with appointments, tasks, correspondence and field photo gallery; Property Book grouped by building with unit-level detail pages, current and historical jobs, correspondence, appointments, tasks, photos and a duplicate-customer hint for the same unit. Units are never merged. |
| 6. Workforce and financial management | Not started | |
| 7. Security and distribution | Not started | |
| 8. Commercial readiness | Not started | |
