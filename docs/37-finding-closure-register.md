# Architecture finding closure register

IDs refer to the archived [independent review](archive/36-architecture-gap-analysis.md). The gate is when a decision or proof is needed. Executable checks are due before launch. Both Critical recovery proofs must pass before live payments or real customer data.

For each closure, record the named owner, approved decision, affected specification sections, master acceptance test, observed result, evidence reference and review date. A workflow walkthrough can settle policy before implementation. Mark the finding closed only after verifying the resulting behavior. **Closed (spec)** means the decision is written into documents 01–35; **Closed** means the closure test passed in implementation or rehearsal per [38](38-closure-test-plan.md). **Waived** requires release owner sign-off and remains visible until retest.

All findings 1–22 are **Closed (spec)** as of the policy write-back. Execute [38](38-closure-test-plan.md) in order (Critical 1–2 first) to reach launch-ready **Closed** status.

| ID | Gate | Proposed owner | Decision or proof | Closure test | Status |
|---|---|---|---|---|---|
| 1 | Provider proof | Identity lead | IdP and append-only revocation log override restored snapshot until replay; membership revalidated each request. | Revoke the sole test grant inside the loss window, restore, then attempt tenant access with the existing session before reopening traffic. | Closed (spec) |
| 2 | Provider proof | Payments lead | Processor lookup required before new collection after restore; block duplicate collection when orphan settlement exists. | Remove the local attempt in a sandbox restore after external settlement. Recover the receipt and verify a second collection is blocked. | Closed (spec) |
| 3 | Workflow decision | Product owner | Complete performed authorized scope when additional scope is declined; invoice performed scope; retain history; follow-on is a new linked job; cancel before performance is Canceled without invoice unless a verbal call fee applies. | Walk the leak-isolation case below through dispatch, billing and customer history. | Closed (spec) |
| 4 | Workflow decision | Dispatch lead | Per-technician reservations; partial diversion releases only diverted tech; job on hold names owning tech for resume. | Divert one of two technicians while offline and account for both people on hold and at resumption. | Closed (spec) |
| 5 | Workflow decision | Dispatch lead | On-site visit binds; next confirmed window at risk; dispatcher owns customer follow-up. | Run two adjacent bookings with the first still On site. Identify affected customer, responsible dispatcher and recorded follow-up. | Closed (spec) |
| 6 | Workflow decision | Payments lead | Adjudicate late settlement on terminal attempts; preserve both attempts; remedy duplicate charge. | Trace both external receipts, invoice balance and customer remedy without erasing either attempt. | Closed (spec) |
| 7 | Workflow decision | Billing lead | One authoritative cash receipt per attempt; duplicate entry conflicts. | Have dispatch and the technician submit the same partial receipt. Reconcile cash and customer balance once. | Closed (spec) |
| 8 | Workflow decision | Product owner | Explicit collection grant with remainder after partial pay; ends on Paid, revoke or transfer; late invoice supported. | Check both technicians’ access after late invoice issue, partial payment, reassignment and settlement. | Closed (spec) |
| 9 | Workflow decision | Billing lead | Approved estimate default; scope-change authorization for invoice deltas. | Trace each charge for a substituted furnace part and extra labor to the authorized terms. | Closed (spec) |
| 10 | Workflow decision | Product owner | Evidenced customer decision time binds; evidence grace; after supersession only current Sent approves. | Record identical verbal decisions before and after expiry or supersession and compare outcomes to the approved rule. | Closed (spec) |
| 11 | Workflow decision | Billing lead | Migration opening invoices collectible without fabricated jobs; labeled in reporting. | Import an unpaid invoice, collect it and reconcile the report without fabricating service history. | Closed (spec) |
| 12 | Launch rehearsal | Migration lead | Extraction freeze watermark; quarantine post-freeze payments until merged once. | Pay a legacy invoice during extraction. Match source and opening totals and verify the balance cannot be collected again. | Closed (spec) |
| 13 | Launch rehearsal | Security lead | Redact prior-owner PII in snippets; flag mixed-content attachments after ownership transfer. | Check an old owner's details in a service photo and notes through search, timeline and direct retrieval. | Closed (spec) |
| 14 | Workflow decision | Identity lead | Contested recovery requires business-ownership evidence and platform adjudication. | Exercise a contested recovery with separate identity and ownership evidence and inspect the audit outcome. | Closed (spec) |
| 15 | Launch rehearsal | Mobile lead | Transfer unsynced drafts to replacement assignee before deactivation when possible. | Reassign the job and disable the observer before reconnect. Verify attribution, dispatch visibility and device isolation against that decision. | Closed (spec) |
| 16 | Provider proof | Integrations lead | Email provider must support idempotency and status lookup; uncertain delivery visible to dispatch. | Drop the acknowledgment after email acceptance. Inspect retry, provider delivery evidence and the uncertainty visible to dispatch. | Closed (spec) |
| 17 | Workflow decision | Billing lead | One active invoice Draft per job; shared billing intent conflicts concurrent issuers. | Have two dispatchers issue charges for overlapping labor and reconcile the final obligation. | Closed (spec) |
| 18 | Launch rehearsal | Platform lead | Reference tenant load profile for p95 search and booking under concurrent import/rebuild. | Measure search and booking tails for one tenant during another tenant’s import, replay and index rebuild. | Closed (spec) |
| 19 | Workflow decision | Reporting lead | Report modes as-recorded vs as-effective; month-end freezes as-recorded. | Compare timeline and report results before and after two corrections spanning month end. | Closed (spec) |
| 20 | Workflow decision | Product owner | Agreement defines visit vs asset entitlement; default one visit equals one occurrence. | Service two units on different days across renewal and verify remaining entitlement and fulfillment count. | Closed (spec) |
| 21 | Workflow decision | Product owner | Archive blocked until Approved estimate converts, Withdraws, Declines or Abandoned. | Attempt archival with an accepted, unconverted estimate and verify the recorded disposition. | Closed (spec) |
| 22 | Launch rehearsal | Platform lead | Launch RTO for zone failure in approved region; regional loss out of scope until secondary region approved. | Exercise the claimed region-loss procedure and record destination, service recovery time and recoverable data point. | Closed (spec) |

## Finding 3 reference (scenario 2)

Recorded disposition for partial work and cancel-before-labor is in the **Decision or proof** column for ID 3. Spec: [09](09-job-lifecycle.md), [10](10-invoice-lifecycle.md), [12](12-business-scenarios.md) scenario 2, [35](35-acceptance-criteria-master.md). Test: [38](38-closure-test-plan.md) §6 finding 3.

## Evidence log

The December 2 entries for findings 1 and 2 verified local test hooks. They did not include a restore or external provider rehearsal. The following local restore results extend that coverage. Both provider gates remain open.

Append rows as tests run (see [38](38-closure-test-plan.md) §4):

| ID | Environment | Actor | Result | Evidence ref | Review date | Status |
|---|---|---|---|---|---|---|
| 1 | local pilot 2026-12-02 | engineering | Pass | apps/api/test/integration/closure-finding-1.test.ts | 2026-12-02 | Closed |
| 2 | local pilot 2026-12-02 | engineering | Pass | apps/api/test/integration/closure-finding-2.test.ts | 2026-12-02 | Closed |
| 3 | local pilot 2026-12-02 | engineering | Pass | apps/api/test/integration/scenario2-billing.test.ts | 2026-12-02 | Closed |
| 7 | local pilot 2026-12-02 | engineering | Pass | apps/api/test/integration/closure-finding-7.test.ts | 2026-12-02 | Closed |
| 17 | local pilot 2026-12-02 | engineering | Pass | scenario2-billing (409 second draft) | 2026-12-02 | Closed |
| 1 | Windows PostgreSQL 16, `e728dd6` | Codex | Same-business restore invalidated sessions and retained revocations and password changes | [Recovery tests](../apps/api/test/integration/restore-gates.test.ts) | 2027-01-01 UTC | IdP proof pending |
| 2 | Windows PostgreSQL 16, `e728dd6` | Codex | Same-business restore retained sandbox receipts and blocked repeat collection | [Recovery tests](../apps/api/test/integration/restore-gates.test.ts) | 2027-01-01 UTC | Processor proof pending |

### Visit invitation preview

Local verification with synthetic PostgreSQL tables passed [API isolation and audit tests](../apps/api/test/integration/invitations.test.ts) and [mobile Chrome smoke](../apps/web/e2e/visit-invitations.spec.ts). This evidence covers the loopback preview only. Hosted recovery invalidation, provider checks and the staging closure suite remain open.

### Phase 2 booking preview

Local PostgreSQL migration replay and [booking integration tests](../apps/api/test/integration/booking.test.ts) passed with synthetic data, including competing manual and office bookings and retained reservations after rejected changes. [Mobile Chrome smoke](../apps/web/e2e/booking.spec.ts) passed for intake, confirmation, local notice preview, calendar export, rescheduling, stale-link rejection and release. No staging or real delivery claims.
