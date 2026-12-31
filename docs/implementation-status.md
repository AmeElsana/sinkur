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
| 3. Email and document intelligence | Not started | |
| 4. Review and correction engine | Not started | |
| 5. Operational experience | Not started | |
| 6. Workforce and financial management | Not started | |
| 7. Security and distribution | Not started | |
| 8. Commercial readiness | Not started | |
