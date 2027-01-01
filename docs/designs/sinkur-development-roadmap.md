# Sinkur development roadmap

## Checkpoint • December 31, 2026

The next step is to recover the local onboarding and mailbox changes, compare them with main, and verify them on an isolated database. This document tracks the product rollout separately from the original MVP phase numbers. It does not change the approved lifecycle or grant permission to publish customer records.

### Evidence and gaps

| Checkpoint | Evidence | Remaining verification |
| --- | --- | --- |
| Public main at 4a962c9 | Five commits through whole-mailbox intelligence and trade operations assistants. Earlier work includes Today, local setup, Project inbox, historical migration and portable startup. | Repository history and README reviewed. Full build and runtime tests pending. |
| Onboarding 5600c43 | Previously reported local commit with business profile, trades, team size, optional imports, review page and conditional Today indicator. | Recover the original branch and verify migrations, profile persistence and navigation. |
| Local roadmap 3994cf8 | Previously reported plan checkpoint. | Reconcile with this document when recovered. |
| Provider pilot a79eca3 | Previously reported local Gmail and Outlook readers, incremental windows and mailbox checkpoints. | Recover code and rerun tests. Developer tokens do not establish user sign-in. |
| Subsequent OAuth work | Interrupted during account and API integration. | Inspect uncommitted changes before editing. Token storage, refresh and scheduled sync remain unconfirmed. |

The public repository showed only main at inspection. The older setup archive already includes the separate 49-file setup patch. Four isolated extraction scenarios passed on that archive for work order metadata, currency, missing currency and tentative completion. This does not certify current main or the provider pilot.

## Recovery first

- [ ] Preserve the original working tree, including uncommitted source changes. Inspect status, local branches, history and diffs before switching branches. Never publish credentials, raw mail, databases, backups or real customer documents.
- [ ] Compare the recovered branch with current main. Preserve newer changes, reconcile this roadmap with the local version and restore missing code on a separate branch. Avoid force pushes.
- [ ] Run type checks, production build, unit and integration suites, native PostgreSQL migration tests and Playwright smoke tests on disposable fixtures. Record the exact revision and remaining gaps.

## Implementation sequence

1. **Onboarding.** Preserve the existing Today visual design, navigation conventions and advanced imports. Allow multiple trades and optional team setup. Make skipping mail possible. Test saved profiles, reentry and the review badge.
2. **Mailbox connection.** Keep sign-in separate from read-only Gmail or Microsoft consent. Support multiple accounts, manual files and advanced IMAP. Use OS credential storage, token refresh and disconnect. Import seven days first, then 30 and 90 in the background, with older history optional. Provide five-minute polling, pause, retry, manual refresh, last success and wake recovery. Test pagination, interrupted windows, duplicate replay, revocation and account isolation. Verify both providers with consenting test accounts before marking complete.
3. **Extraction and matching.** Use local deterministic rules and optional validated templates without mandatory paid AI. Keep evidence, exclude unrelated personal mail and handle PDF revisions. Distinguish customers, payers, tenants, properties, units and jobs. Test the same building with different units, separate repairs at one address and duplicate attachments across inboxes. Route conflicts to review. Protect manual edits.
4. **Review and corrections.** Consolidate correspondence, prioritized exceptions and activity history. Allow a one-time correction or a reviewed reusable rule. Support undo, safe bulk actions and a daily summary. Require approval for consequential changes. Never infer payment, dispatch or completed work from a request.
5. **Operations.** Extend Today with optional modular views, saved filters, calendar visits and a dismissible briefing. Keep completed tasks below open ones and preserve them on resync. Make current and historical work, documents and photos accessible by exact unit. Verify ambiguous records stay unassigned.
6. **Workforce and billing.** Add trade presets, vendor suggestions, workload and permission controls. Separate recurring visits from billing schedules. Test editable document templates, configurable approval thresholds and duplicate-safe numbering on explicit invoicing. Never send invoices automatically. Keep proposed features distinct from implemented financial lifecycles.
7. **Local distribution.** Retain Next.js, Fastify, TypeScript and local PostgreSQL. Verify offline access, manual backup and restoration, desktop startup, signed updates and rollback on Windows and macOS. Keep network access off by default. Test authorization before optional local sharing.
8. **Commercial release.** Validate trial, subscription tiers, licensing outage behavior and Google, Microsoft or email sign-in separately from mailbox permissions. Keep business data local. Defer hosted forwarding, remote access and optional accounting integrations.

## How to keep this current

Update this file in each implementation pull request. Record the date, phase, affected paths, PR or tested commit, tests run and results, known gaps and next action. Mark work verified only against a named revision. Link relevant design and acceptance changes in the same PR. Use synthetic fixtures and omit customer identifiers and secrets.

## Progress log

| Date | Phase | Revision | Change | Tests | Next action |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | Recovery | `03e1540` | Fetched all branches, tags and PR refs. Checkpoints `5600c43`, `3994cf8` and `a79eca3` are not on GitHub (commit API returns 422); their features are rebuilt from this roadmap on `feature/sinkur-implementation`. Added `docs/implementation-status.md`, `docs/development-handoff.md` and `docs/testing-results.md`. | Baseline recorded in `docs/testing-results.md`. | Phase 1 onboarding. |
| 2026-12-31 | 1 | feature branch | Business profile onboarding, optional email, Needs review page and Today notice, grouped navigation, editable profile, invoice reference search. | Typecheck, build, 26 unit, 27 integration, 15 smoke, browser walk-through. | Phase 2 email sync. |
| 2026-12-31 | 2 | feature branch | Mail accounts, read-only OAuth (PKCE), OS credential store, IMAP and synthetic adapters, five-minute scheduler with leases, checkpoints, progressive history, cross-inbox de-duplication, Settings → Email accounts. | Typecheck, build, 40 unit, 36 integration, 16 smoke. | Phase 3 extraction. Live OAuth needs publisher client registration (`docs/oauth-setup.md`). |
| 2026-12-31 | 3–4 | feature branch | Deterministic extraction (text, HTML, forwards, PDF, .docx, EML, MBOX) into reviewable records with safety rules, duplicate and revision links; review engine with corrections, history, accept, reject, restore, merge, split, move, remembered rules, safe bulk and daily summary. | Typecheck, build, 20 domain, 40 unit, 39 integration, 17 smoke. | Phase 5 operations. OCR for images and scans is a documented gap. |
| 2026-12-31 | 5 | feature branch | Tasks, appointments, calendar, job list/tile/Kanban with saved filters, job workspace and gallery, Property Book, modular Today with presets. Fixed weak-fingerprint duplicate collapse. | Typecheck, build, 23 domain, 43 unit, 43 integration, 20 smoke, visual review. | Phase 6. |
| 2026-12-31 | 6 | feature branch | Directory, agreements, templates, transactional numbering, proposal threshold; job page now creates drafts and the invoice page finalizes. | Typecheck, build, 30 domain, 43 unit, 48 integration, 21 smoke. | Phase 7. |
| 2026-12-31 | 7 | feature branch | Local accounts and permissions, LAN gate, backups and restore, launcher with embedded PostgreSQL, background start, signed updates with rollback, deployment guide. | 33 domain, 13 launcher, 43 unit, 55 integration, 22 smoke, accounts e2e, launcher/update/LAN runs on Linux. | Phase 8. Native installers need certificates. |
| 2026-12-31 | 8 | feature branch | Trial, signed licenses, seats and features that never lock records, renewal that survives outages, account activation with PKCE, license kept out of backups. | 37 domain, 43 unit, 60 integration, 23 smoke, 13 launcher. | Publisher portal, license server, payments and OAuth registration need decisions. |
| 2027-01-01 UTC | Stabilization | `e728dd6` | Windows launcher and login, exact-unit work orders and historical imports, migration 0023, access and settlement recovery in apps/api, apps/web, apps/launcher and packages/db. | Typecheck and build passed. 95 unit, 63 integration, 24 browser smoke and 1 local account test passed. See [results](../testing-results.md). | Verify live identity and external processor recovery before real data or payments. |
| 2027-01-01 UTC | Combined 0.8.0 | `2e6c50d` | Integrated `f90903f` in apps/api, apps/web and apps/launcher. Verified Project inbox job creation, protected property-specific jobs and fixed Windows status process exit. | Build and typecheck passed. 96 unit, 64 integration, 25 browser smoke and 1 account test passed. See [results](../testing-results.md). | Review the combined branch and complete the external recovery proofs. |
