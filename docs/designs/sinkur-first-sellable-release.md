# Sinkur’s first sellable release

**Release tracker · Based on Sinkur 0.8.0**

## Current progress

| Phase | State | Evidence and remaining work |
| --- | --- | --- |
| 1. [Customer invitations](connect-access-v1.md) | Local preview verified | [Access tests](../../apps/api/test/integration/invitations.test.ts) and [mobile smoke](../../apps/web/e2e/visit-invitations.spec.ts). Hosting and recovery validation remain open. |
| 2. [Online booking](online-booking-v1.md) | Local preview verified | [Reservation races](../../apps/api/test/integration/booking.test.ts) and [mobile smoke](../../apps/web/e2e/booking.spec.ts). Invite-only, simulated email. Public intake and delivery remain open. |
| 3. [Digital estimate acceptance](digital-estimates-v1.md) | Local preview verified | [Integration checks](../../apps/api/test/integration/digital-estimates.test.ts) and [mobile approval](../../apps/web/e2e/digital-estimates.spec.ts) passed on a disposable schema. Windows regression passed with 69 integration checks, 96 unit checks and 29 browser checks. Hosted delivery and recovery with digital evidence remain open. |
| 4. [Contractor payments](offline-payments-v1.md) | Local pilot | ACH, check, cash and wire receipts, CSV/OFX/QFX credits and mailbox advice with reviewed allocations. [Review](reviews/offline-payments-v1.md). Hosted debit collection deferred. |
| 5. Pilot operations | Local drills verified | [Operator guide](../pilot-operations.md), configurable contact, ledger export, API and database health, backup integrity, posting and reversal recovery checks. Staffed support, release ownership, external recovery and live pilot evidence remain open. See [closure evidence](../37-finding-closure-register.md). |

Update this table in each feature change with its scope, tests and outstanding release gates. Use synthetic data only until the gates below pass.

## The decision in one minute

Sell to small residential contractors who schedule by phone, manage work through email and chase invoices manually. Start with one trade in one market. Residential painting is the proposed first test because it has a clear estimate, site visit, approval and final invoice.

**The promise to the contractor** is that a homeowner can request a visit, approve the quoted work and pay the invoice from a phone. The office sees the entire job without retyping information. The homeowner needs no app or permanent account.

**Sell a guided demo now.** Use fictional jobs to recruit three design partners and test willingness to pay. Offer a paid live pilot only after the release gates below pass. Keep the full portal, enterprise features and automated marketing for later.

## What we need to compete on

ServiceTitan supports [online booking](https://help.servicetitan.com/v1/docs/scheduling-pro-best-practices), [dispatch](https://www.servicetitan.com/features/dispatch-software) and [invoice payment links](https://help.servicetitan.com/docs/guide-to-online-payments). Those are the benchmarks for the customer journey. The first release offers office-confirmed appointment requests. Instant booking remains a competitive gap.

Our bet is that a small contractor will switch for easier setup, less duplicate entry and fewer calls about scheduling and payment. Validate this against the buyer’s current workflow before claiming an advantage.

## One job from start to finish

| Step | Homeowner experience | Contractor experience | Release check |
| --- | --- | --- | --- |
| 1. Request | Open a branded link, enter contact details and service address, describe the job and choose preferred windows. | Review a new request beside existing email leads. Confirm the customer and exact address or unit. | Duplicate submissions produce one request. A preferred window is clearly labeled as pending. |
| 2. Schedule | Receive a confirmed visit time, add it to a calendar or request a change. | Check crew availability and travel time, then reserve the visit and send confirmation. | Two staff cannot confirm overlapping assignments. A reschedule request keeps the original booking until the office confirms a replacement. |
| 3. Approve | Review scope, price and exclusions on a phone. Approve, decline or ask a question. | Send a versioned estimate and see who accepted which terms. Confirm the work date separately from the estimate visit. | A superseded or expired estimate cannot be approved. Repeated approval creates no duplicate job. |
| 4. Complete | Receive a completion summary and see any agreed changes. | Assign the technician, capture notes and photos, record added consent and review the draft invoice. | Only authorized, performed work is billed. The contractor explicitly issues the invoice. |
| 5. Pay | Open an itemized invoice, use hosted card checkout and receive a receipt. | See pending, paid or needs-review status and follow up on outstanding balances. | The processor confirms settlement. Repeated clicks, delayed events and restored backups cannot collect or post twice. |

**Example demo.** A homeowner requests a living-room repaint for Friday. The office offers Saturday for the estimate visit. The homeowner accepts a $1,200 quote, declines a $200 trim add-on and confirms the work date. The crew records completion. The homeowner pays $1,200 once. The office sees a zero balance and the declined trim remains in the history.

## Build in this order

| Order | Deliverable | What exists | What remains |
| --- | --- | --- | --- |
| 1 | Safe customer access | Local accounts, business profiles and tenant-scoped APIs | Host a mobile web page with branding and revocable, expiring invitations. Separate appointment, approval and payer access. Verify the intended recipient for sensitive actions. |
| 2 | Booking requests | Project inbox, customers, properties, calendar and overlap warnings | Add a public request form, spam protection, transactional reservation checks, confirmation and rescheduling emails. Provide one shareable website link. |
| 3 | Estimate acceptance | Staff estimates, jobs, field workflows and timelines | Add a customer-readable quote, acceptance evidence, revision safeguards and a completion summary. |
| 4 | Invoice payment | Invoices, cash recording, partial Stripe integration and local recovery tests | Record independently received funds, review statement credits and remittances, and reconcile split allocations. Hosted collection is deferred. |
| 5 | Pilot operations | Windows launcher, backups and automated tests | Add repeatable onboarding, support contact, data export, monitoring, recovery drills and a per-business rollback procedure. |

Start provider registration and recovery work alongside step 1. Run the complete demo after each milestone using synthetic records. Submit implementation designs through [EGM](../EGM-WORKFLOW.md) before building new modules.

### Architecture boundary

Use the existing office and field application. Give customers a small hosted web experience, provisionally called **Sinkur Connect**. Never expose the local office computer or database to the internet. For the connected pilot, use one authoritative hosted record per business. Keep the local launcher for evaluation until a supported migration path exists.

Use the existing modular API, PostgreSQL and background workers. Separate businesses in queries, file access and queues. Keep card entry with the processor. Record outbound messages and retries so a restart cannot silently send a second confirmation. If availability or payment state is uncertain, display pending and route the exception to the office.

## From demo to first paying customer

1. **Recruit.** Interview five owner-operators. Ask each to walk through their last booking, estimate revision and overdue invoice using fictional examples. Record time, handoffs and tools used.
2. **Demonstrate.** Run the example above on a phone and an office screen. Clearly label simulated steps. Ask the contractor to repeat it without coaching and identify what would prevent a switch.
3. **Test the offer.** Propose one monthly business subscription with guided setup, office and crew access, booking links and payment links. Keep homeowner access free. Quote processing and messaging costs separately. Record willingness to pay at a stated price before designing tiers.
4. **Pilot.** After required approvals, start with one business in shadow mode. Compare records against its current system without sending messages or charging customers. Enable individual workflows after sign-off. Expand to three firms after a clean review week.

### Go or hold

| Decision | Proposed evidence |
| --- | --- |
| Ready for customer data? | Pass external identity recovery and processor reconciliation findings 1 and 2. Verify tenant isolation, privacy and retention decisions. Obtain authorization for the pilot. |
| Ready for payments? | Merchant approved. Test success, failure, duplicate submission, delayed settlement, refund and restore in the processor sandbox. Require explicit approval before live collection. |
| Ready for production? | Complete [acceptance criteria §10](../35-acceptance-criteria-master.md), [closure tests](../38-closure-test-plan.md) and the [evidence register](../37-finding-closure-register.md). Assign a release owner. |
| Worth expanding? | At least 8 of 10 homeowners finish the mobile demo unassisted. Reduce median office handling time by 30% on comparable jobs. At least two of three pilot firms agree to continue at the quoted price after four weeks. Treat these as early signals. |

Stop the affected workflow on any unauthorized disclosure, double booking, duplicate charge or unexplained balance. Preserve evidence and reconcile before re-enabling it.

## Future reference • What waits

| Capability | Bring it forward when… |
| --- | --- |
| Instant booking, route-aware slots and cancellation waitlists | Standard visit durations and accurate capacity make automatic confirmation reliable. |
| SMS reminders, arrival updates and technician tracking | Missed visits remain costly after email reminders. Establish consent and location privacy rules first. |
| Deposits, wallets, bank payments, QR codes, installments and financing | Pilot data identifies checkout friction or lost bookings. Validate processor support and refund rules by market. |
| Homeowner accounts, service history, warranties and recurring maintenance | Repeat customers need more than individual links. |
| Separate resident, manager, owner and accounting experiences | A property contractor needs access coordination, approval limits, consolidated statements and batch payment across units. |
| Website widget, lead attribution, referrals and automated follow-up | Contractors can reliably fulfill demand and want to grow lead volume. |
| Portfolio approvals, invoice evidence packets, accounting sync and revenue recovery | Billing disputes, reconciliation effort or unbilled work become the largest measured bottleneck. |

For detailed infrastructure, provider drills, competitive research and capacity targets, see the [scale and pilot plan](sinkur-scale-and-pilot-plan.md). This document sets the narrower first sales offer.
