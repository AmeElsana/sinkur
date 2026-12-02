# Sinkur session summary — December 1–2, 2026

Sinkur’s office home now opens on **Today**, where a dispatcher can review appointments, book a customer follow-up, and see open jobs across the service area.

## Today dashboard

- Added a Today navigation item, a local-date heading, and a **New call** shortcut to the dispatch intake form.
- Added a week selector and daily agenda showing appointment times, customers, service types, and assigned technicians. Selecting a day in the weekly workload chart opens the same agenda. The chart measures scheduled visits per day. Technician availability and visit duration are not recorded.
- Added customer follow-ups ordered by the oldest unscheduled job. A dispatcher can open the customer record or book a date and time with the configured pilot technician directly from the dashboard.
- Added a dispatch briefing based on the count of jobs awaiting scheduling. When `OPENAI_API_KEY` is configured, the server can generate a sentence from that count. A factual summary covers missing configuration and generation failures. `SINKUR_BRIEFING_MODEL` optionally selects the model.
- Added a dispatcher-only, tenant-scoped Today endpoint for visits, follow-ups, and active jobs. Scheduling now accepts a visit time and checks the job’s current status before committing an assignment.

## Dispatch map

The map sits beside the desktop agenda and stacks beneath it on phones. It shows service locations for all open jobs, including unscheduled and on-hold work. Changing the calendar day affects only the agenda.

- **Map and markers.** MapLibre GL JS renders the light OpenFreeMap Positron street map. Customer names label individual sites, and shared addresses display a job count. The US Census Geocoder resolves the service property attached to each job. Missing addresses and failed lookups link back to the affected records.
- **Job details.** Selecting a site centers the map and opens a bottom panel with the customer, status, appointment and technician details when available, and a link to each job at that site.
- **Navigation.** High-contrast **+** and **−** controls in the upper-right have 44-pixel touch targets. Scroll-wheel and pinch zoom are enabled. The recenter control fits all located jobs back into view.
- **Design history.** The first version offered a day-specific Agenda/Map toggle using Leaflet. A later version used OpenLayers and grayscale tiles. The final implementation uses an always-visible MapLibre board with customer-name markers.

## Northern Virginia pilot data

Created three unscheduled demo service calls at public addresses and verified that all three appear as distinct pins. The links open the records in the local pilot.

| Job | Service address |
| --- | --- |
| [Demo - Arlington](http://127.0.0.1:3000/jobs/7ffb0885-93c5-4657-9a17-ff5f6396a597) | 1015 N Quincy St, Arlington, VA 22201 |
| [Demo - Reston](http://127.0.0.1:3000/jobs/eb1f22b3-93ca-4ec6-bfe8-54ea7f5f99b7) | 11925 Bowman Towne Dr, Reston, VA 20190 |
| [Demo - Herndon](http://127.0.0.1:3000/jobs/ad6ee433-c98f-4c21-9898-88a812de99aa) | 768 Center St, Herndon, VA 20170 |

## Fixes and verification

- Scoped hydration-warning suppression to the root `<body>` after Grammarly added attributes before React loaded. Reproduced the extension attributes in Edge and verified hydration without the reported warning.
- Checked the home page against the local API. Browser checks covered day selection, shared-site markers, job links, missing locations, lookup failures, recentering, and a 390-pixel phone layout. The final zoom check used the three persisted Virginia jobs and confirmed that both buttons changed the map scale.
- TypeScript checks passed for the web app and API during the session.

## Implementation references

**Approved design:** [today-dashboard-v1.md](designs/today-dashboard-v1.md)

**Code:** [today.tsx](../apps/web/app/today.tsx) · [visit-map.tsx](../apps/web/app/visit-map.tsx) · [today.css](../apps/web/app/today.css) · [today API](../apps/api/src/routes/v1/today.ts) · [design system § office home](20-design-system-spec.md)

## CRM essentials (checkpoint)

Shipped per [crm-essentials-v1.md](designs/crm-essentials-v1.md): customer and invoice directories with cursor pagination, customer edit/notes/properties, follow-on jobs, estimate draft→send→approve, app shell + status badges. DB migration `0005_crm_essentials.sql` (`estimates.linked_job_id`).

## Payments & search (API)

Migrations `0003`–`0004`: payments schema, customer search index. Routes: payments, memberships, search, Stripe webhook stub. Closure integration tests for findings 1, 2, 7 and scenario paths (estimate, billing, pay).

## Testing policy

- API: `pnpm --filter @sinkur/api test` (integration suite including `today.test.ts`).
- Web smoke: with API `:3001` and web `:3000` running, `pnpm test:smoke` (@smoke Playwright). See [playwright-smoke-v1.md](designs/playwright-smoke-v1.md).
- EGM rule: same change set ships API tests + smoke when touching office/field web routes.

## Stop point (2025-12-02)

Local pilot is runnable with migrated Postgres, `DEV_TENANT_ID` in `.env`, and sandbox flags documented in `.env.example`. Doc [38-closure-test-plan.md](38-closure-test-plan.md) is **not** fully closed in staging—local evidence recorded in [37-finding-closure-register.md](37-finding-closure-register.md) for a subset of findings.

**Next session (suggested):** CI for integration + smoke; remaining doc 38 staging pass; field `/my-jobs` smoke when UX changes.
