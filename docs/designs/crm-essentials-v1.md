# CRM essentials v1 — Office directory and record hygiene

| Field | Value |
|-------|--------|
| **Status** | Approved |
| **Approved** | 2025-12-02 |
| **Owner** | Product / engineering |
| **Parent** | [sinkur-mvp-v1.md](sinkur-mvp-v1.md) (Approved) |
| **Contract** | [docs/README.md](../README.md) Tier A lifecycles 07–11, [14](../14-timeline-event-system.md) |

Extends the MVP pilot with seven office CRM essentials identified in product review (2025-12-02). Does not change payment closure gates or deferred migration/integrations.

## 1. Goal

Office estimate mutations serialize retries by tenant and idempotency key in the write transaction. Drafts validate customer and property ownership. Send and approval lock the estimate before checking state. Repeated approval returns the existing job. See [regression coverage](../../apps/api/test/integration/digital-estimates.test.ts).

Make Sinkur usable as a **minimal operations CRM**: find customers and invoices, maintain records, attach notes, run estimate steps before job open, and branch follow-on work — without sales pipeline, marketing, or equipment modules.

## 2. Seven deliverables

| # | Deliverable | API | Web |
|---|-------------|-----|-----|
| 1 | **Customer directory** | `GET .../customers?cursor=&limit=&q=` | `/customers` table + search |
| 2 | **Edit customer & add property** | `PATCH .../customers/{id}`, `POST .../customers/{id}/properties` | Forms on customer detail |
| 3 | **Invoice index** | `GET .../invoices?status=&cursor=&limit=` | `/invoices` table |
| 4 | **Follow-on job** | Existing `POST .../jobs` with `predecessorJobId` | Panel on completed job |
| 5 | **Estimate lifecycle (pilot)** | Draft → Sent → Approved (job on approve); no supersession matrix | `/estimates/{id}` + queue form creates **draft** then routes to detail |
| 6 | **Customer notes** | `POST .../customers/{id}/notes` → `customer_note` timeline | Note form on customer detail |
| 7 | **Paginated lists** | Cursor + `limit` on customers, jobs, invoices list routes | `?cursor=` on directory pages |

## 3. UI rules

- Table-first office lists per [02-product-design-manifesto.md](../02-product-design-manifesto.md) and [20-design-system-spec.md](../20-design-system-spec.md).
- Reuse `tokens.css` / `ui.css`; no default shadcn violet theme.
- Nav: add **Customers** and **Invoices** under Office in `app-nav.tsx`.

## 4. Estimate pilot scope

- States used: **draft**, **sent**, **approved** only (full [08](../08-estimate-lifecycle.md) matrix remains deferred).
- `estimates.linked_job_id` set when Approved creates the job.
- Scenario 1 integration test: customer → draft estimate → send → approve → job → invoice.

## 5. Out of scope

Sales pipeline, equipment, memberships, attachments, Clerk UI, migration import, collection grants.

## 6. Verification

- API integration: update `scenario1-estimate.test.ts` for multi-step estimate.
- Manual: directory pages, edit customer, note, follow-on from completed job, invoice list filter.

## 8. Implementation record

| # | Deliverable | Implemented |
|---|-------------|-------------|
| 1 | Customer directory | `apps/web/app/(office)/customers/page.tsx`, `GET .../customers` cursor |
| 2 | Edit + property | `PATCH .../customers/{id}`, `POST .../properties`, `customer-forms.tsx` |
| 3 | Invoice index | `apps/web/app/(office)/invoices/page.tsx`, `GET .../invoices` |
| 4 | Follow-on job | `createFollowOnJob`, job actions panel |
| 5 | Estimate lifecycle | `estimates.ts` send/approve, `/estimates/[id]` |
| 6 | Customer notes | `POST .../notes`, timeline `customer_note` |
| 7 | Pagination | `pagination.ts`, queue/customers/invoices cursoring |

## 7. Goldfish readiness (2025-12-02)

| Check | Result |
|-------|--------|
| Tenancy on all mutations | Yes — existing tenant auth |
| Dispatcher-only office writes | Yes |
| Timeline on notes and estimate transitions | Yes |
| Drift from MVP | Documented here; MVP thin estimate becomes draft-first UX |
