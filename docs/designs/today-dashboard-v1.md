# Today dashboard & dispatch map v1

| Field | Value |
|-------|--------|
| **Status** | Approved |
| **Approved** | 2025-12-02 |
| **Owner** | Product / engineering |
| **Parent** | [sinkur-mvp-v1.md](sinkur-mvp-v1.md), [20-design-system-spec.md](../20-design-system-spec.md) § office home |
| **Session log** | [2026-12-02-session-summary.md](../2026-12-02-session-summary.md) |

Post-MVP pilot UX: office home is **Today** (`/`), not a marketing landing. Aligns with manifesto table-first dispatch and 44px field targets where controls appear on the map.

## 1. Goal

Give dispatchers one screen for **today’s agenda**, **unscheduled follow-ups**, **workload by day**, and a **map of open jobs** with geocoded service properties.

## 2. Deliverables

| Area | Behavior |
|------|----------|
| **Today API** | `GET /v1/tenants/{tenantId}/today` → `visits`, `followups`, `activeJobs` (dispatcher only) |
| **Agenda** | Week selector; day picks agenda list (time, customer, type, tech when scheduled) |
| **Follow-ups** | Unscheduled jobs oldest first; book visit via existing `POST .../schedule` with `scheduledAt` |
| **Briefing** | Optional one-line LLM when `OPENAI_API_KEY` on web server; otherwise factual count |
| **Map** | MapLibre + OpenFreeMap Positron; Census geocoder via `GET /api/visit-location/[id]`; pins for all non-terminal open jobs; day selection does not filter map |
| **Schedule** | Job must be `unscheduled` before schedule; invalid `scheduledAt` → 400 |

## 3. Paths (normative)

| Path | Role |
|------|------|
| `apps/web/app/page.tsx` | Loads today workspace + optional briefing |
| `apps/web/app/today.tsx` | Today UI |
| `apps/web/app/today.css` | Dashboard + map chrome |
| `apps/web/app/visit-map.tsx` | MapLibre client map |
| `apps/web/app/api/visit-location/[id]/route.ts` | Census geocode proxy |
| `apps/api/src/routes/v1/today.ts` | Today aggregate read |

## 4. Environment

| Variable | Used by | Required |
|----------|---------|----------|
| `DEV_TENANT_ID` | web | yes (pilot) |
| `DEV_TECHNICIAN_CLERK_USER_ID` | web Today booking | yes (pilot) |
| `OPENAI_API_KEY` | web briefing | no |
| `SINKUR_BRIEFING_MODEL` | web briefing | no (default `gpt-4o-mini`) |

## 5. Out of scope

Technician capacity, visit duration, route optimization, offline map, production Clerk, multi-tenant map isolation tests.

## 6. Verification

Manual: NV demo pins (see session summary), follow-up schedule, agenda day change, map recenter.

Automated: `apps/api/test/integration/today.test.ts` (workspace shape, follow-up → schedule → visit, invalid `scheduledAt`, technician 403).

## 7. Drift notes

- Home no longer lists static links only; queue remains at `/queue`.
- Design system spec [20](../20-design-system-spec.md) updated to describe Today + map board.