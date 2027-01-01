# Sinkur implementation plan • From work order to reconciled payment

**Status** Draft for product and engineering review
**Baseline** Main at `2621e6b`, Sinkur 0.8.0 • 2027-01-01 UTC
**Decision sought** Fund a gated pilot for trade contractors serving property portfolios. Approve new designs separately under [EGM](../EGM-WORKFLOW.md). This plan proposes targets and sequencing. It does not authorize production data, charges or infrastructure purchases.

## 1. The customer and the promise

Start with office teams managing multiple crews and receiving work from several property managers by email. Their daily problem is deciding what changed, who approved it, which unit needs a visit and what remains collectible. Measure success in office minutes saved per correctly billed job.

**Demo case.** One manager sends WO-1842 for apartments 101 and 102. A revised PDF raises the authorization limit for 101 only. The office confirms two separate jobs. A technician completes 101 while 102 awaits access. Sinkur prepares evidence and a draft invoice for 101, keeps 102 open and flags a later payment that needs matching. Replaying the emails or restoring yesterday's database cannot create a second charge. The revised limit is permission to spend, never an invoice amount.

The existing app already has local accounts, sync adapters, record review, Property Book, scheduling, invoicing and sandbox restore tests. [Prior verification](../testing-results.md) covers 186 automated tests. The complete demo above is a proposed acceptance test. Provider recovery, hosted isolation, offline conflicts and live mailbox behavior need separate proof.

## 2. Competitive bets

These vendor pages describe capabilities. They do not establish gaps in competitors' products. Treat the last two columns as hypotheses to test with customers.

| Benchmark | Capability customers may expect | Sinkur opportunity | Test before expanding |
| --- | --- | --- | --- |
| [HubSpot](https://www.hubspot.com/products/crm/team-email) | Shared email and routing | Assign responsibility for the underlying repair across forwarded threads, inboxes and revised attachments. Show the source of every correction. | Two dispatchers review the same revision. Count duplicate actions and handoff time. |
| [ServiceTitan](https://www.servicetitan.com/features/dispatch-software) | Dispatch board and technician coordination | Prioritize access windows, authorization expiry, trade fit and promised dates by unit. Explain the suggested crew and allow override. | Compare late visits and reassignment time with the existing dispatch process. |
| [Jobber](https://www.getjobber.com/features/client-hub/) | Customer requests, approvals and scheduling | Give portfolio managers a consolidated approval and completion view. Residents see access information only. | Track calls and emails per approval. Test occupants, owners and payers against the same job. |
| [Housecall Pro](https://www.housecallpro.com/features/service-agreement-software/) | Recurring work and agreements | Show remaining entitlement per visit or asset and identify covered callbacks before billing. | Reconcile one renewal spanning two units and a callback with zero incorrect charges. |
| [Salesforce Field Service](https://help.salesforce.com/s/articleView?id=000273790&language=en_US&type=1) | Offline field work and history | Deliver a small assignment-specific offline package with authorized scope and relevant site history. | Complete a basement visit offline, reassign it and recover the drafts with correct attribution. |

### Where to invest first

1. **Reduce the cost of switching.** Offer a read-only import preview with customer matches, unmatched units, duplicates and opening balances. Export a reconciliation report and support a reversible trial alongside the incumbent. Never infer a collectible balance from a receipt alone.
2. **Make discrepancies visible.** Show what changed between work order versions, evidence for each field, and the next person responsible. Learn reviewer-approved mappings per business and sender. Disable a rule when its input changes. Keep raw mail and corrections private to that business.
3. **Help contractors get paid.** Assemble an approval, scope, completion photos, sign-off and invoice reference into a reviewable packet. Track rejected invoices by reason. Surface completed unbilled work, expired approvals and unmatched receipts separately. Count recovered revenue only after verified settlement.
4. **Develop distribution through portfolio managers.** After pilot validation, offer a free guest approval flow for named recipients. Test a base office subscription plus active crews against per-user pricing. Measure onboarding labor, storage, support and processing costs per account before setting prices. Avoid charging for guest approvals until willingness to pay is demonstrated.

Defer broad marketing automation, custom scripting, autonomous dispatch, an integration marketplace and multi-region deployment until the core workflow shows repeat usage. Maintain baseline CRM functions including contacts, lead ownership, follow-ups, quote status, searchable history and exports.

## 3. Delivery sequence

Planning assumption: three engineers covering platform, integrations and product, with part-time product, QA and security support. The following 16 weeks are a planning range for a pilot candidate. Registration, external reviews and failed gates can extend it. Assign named owners and re-estimate after week 2. Start provider paperwork immediately.

| Window | Owner and work | Exit evidence |
| --- | --- | --- |
| Weeks 1–2 | Product and platform. Interview 5–8 contractors and 2–3 property managers. Time ten representative orders per shop using fictional examples. Define region, retention, tax jurisdiction, currency, merchant ownership, identity provider and pilot workload. Register publisher-owned Google and Microsoft apps and request payment sandbox access. | Signed decisions, baseline scorecard, approved designs, synthetic dataset and test matrix. Add CI for types, production build, unit, integration, browser and Windows startup checks. Require passing checks for merges. |
| Weeks 3–5 | Platform. Build isolated hosted staging, tenant policies, external identity reconciliation and restore quarantine. Integrations. Implement durable payment attempts, signed webhook receipt and reconciliation. Product. Validate inbox workflows using controlled provider test accounts. | Run recovery drills 1 and 2 below. Test a fresh installation and same-business restore. No customer pilot while either gate is open. |
| Weeks 6–8 | Integrations and product. Harden two mail providers, backfills, attachment processing and reconnect. Add reviewed OCR for scans, revision comparison and an assigned exception queue. | Disconnect, replay and throttling tests pass. Demonstrate WO-1842 through review and scheduling. Measure field accuracy separately by provider and document type. |
| Weeks 9–11 | Product and platform. Complete one unit independently, capture offline evidence, enforce approval limits, issue the correct invoice and reconcile partial payment. Add unbilled-work review and a draft evidence packet. | Run all five business scenarios in [35 §10](../35-acceptance-criteria-master.md) including two dispatchers, reassignment, cancellation, callbacks and late settlement. Obtain product review of exceptions. |
| Weeks 12–14 | Platform and QA. Run tenant isolation, load, backup, zone failover and rollback rehearsals. Test signed updates, schema compatibility, file recovery and offline device loss. | Attach timings and failure logs to [37](../37-finding-closure-register.md). Execute [38](../38-closure-test-plan.md), including contested recovery. Release owner reviews all open decisions. |
| Weeks 15–16+ | Product and operations. Rehearse onboarding with synthetic data. After authorization and required gates, onboard one contractor in read-only shadow mode. Expand to three only after a clean review week. | Daily comparison against existing records. No sends or charges in shadow mode. Enable writes by workflow and tenant only after sign-off. Live collections require separate merchant and release approval. |

## 4. Engineering work packages

### A. Scalable deployment and identity

Keep one modular TypeScript application with separate API and worker processes. Keep the existing local launcher for evaluation. For a connected pilot use a managed PostgreSQL 16 primary with zone redundancy, encrypted point-in-time recovery and private object storage. The hosted database is authoritative for a hosted business. Offer a verified one-way cutover from local storage. Avoid two writable masters.

- Start in `apps/api/src/plugins/tenant-auth.ts`, `lib/local-auth.ts`, `lib/backup.ts` and `packages/db`. Separate staff identity, mailbox consent and commercial license identity. A subscription never grants tenant membership. Require strong authentication for privileged actions and test role changes on active sessions.
- Scope keys and relationships by business. Set database tenant context transactionally, enforce row policies with a restricted runtime role, and test connection reuse across two businesses. Authorize file downloads, exports, notifications, jobs and search independently. Keep migration and recovery roles separate.
- Store revocations outside the recoverable snapshot. Enter recovery mode before serving traffic. Reconcile current provider grants and revocations, invalidate sessions, rebuild derived indexes, reconcile money, then deliberately restart workers. If a required authority is unavailable, keep affected operations blocked. Record who reopened each capability.
- **Drill 1** Grant access, snapshot, revoke, restore into an empty environment, replay old sessions and attempt fresh sign-in. Require zero unauthorized reads or writes across API, search and file paths. Repeat with provider downtime and a second unaffected business.

### B. Payments and reconciliation

Start in `routes/v1/payments.ts`, `routes/webhooks/stripe.ts` and `lib/processor-lookup.ts`. The current orphan check reads sandbox rows. The webhook handler reserializes JSON. Address both before real collection.

1. Lock the invoice, validate the remaining amount and collection grant, and persist a uniquely identified attempt plus durable work item in one transaction. Release the lock before contacting the processor. Reuse the attempt key on ambiguous retries and retain the internal ledger beyond provider key retention. [Stripe idempotency](https://docs.stripe.com/api/idempotent_requests)
2. Verify the original request bytes, persist verified events once per merchant and event ID, acknowledge durable receipt, then process asynchronously. Reconcile duplicate and out-of-order deliveries against provider state. Match merchant, business, invoice, amount, currency and attempt before recording funds. [Stripe webhooks](https://docs.stripe.com/webhooks)
3. Maintain an external recovery trail for attempt references and a processor reconciliation watermark. After restore, enumerate overlapping processor activity including receipts whose local reference disappeared. Match against the ledger and route exceptions to a billing owner. If lookup is incomplete, block repeat collection, including cash, for affected balances.
4. **Drill 2** Snapshot before collection. Settle two partial payments in the processor sandbox, lose the second local attempt, restore, delay and repeat callbacks, then retry from two devices. Require one posting per receipt, correct net balance and no second charge. Exercise refunds, disputes, failed lookups and late success separately.

### C. Email and document intake

Extend `apps/api/src/lib/mail/`, `extract-pipeline.ts` and `routes/v1/records.ts`. Begin with publisher-owned test inboxes containing synthetic mail. Confirm applicable Google verification and assessment requirements for local and hosted data flows before choosing the production consent model. [Google restricted scopes](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)

- Keep read-only PKCE consent separate from staff login. Use OS storage locally and a managed secrets service for hosted tokens. Test rotation, revocation and account removal. Never copy production tokens into staging.
- Exercise expired Gmail history with a bounded resync and duplicate suppression. Persist Graph delta checkpoints per folder, following all pages before advancing. Explicitly label inbox-only coverage until other folders are verified. [Gmail sync](https://developers.google.com/workspace/gmail/api/guides/sync) and [Microsoft Graph delta](https://learn.microsoft.com/en-gb/graph/delta-query-messages)
- Isolate attachment parsing with time, size and memory limits. Quarantine unreadable documents. Retain source references and content hashes. Present uncertain addresses, conflicting revisions and money fields for human confirmation. Email cannot authorize a payment, complete a job or override a manual correction.

### D. Capacity, observability and rollback

- Use a transactional outbox, leased jobs and idempotent consumers. Partition work by business and mailbox. Give interactive dispatch reserved connections and prioritize recent changes over archive imports. Bound concurrency per provider and tenant. Use backoff, visible failed jobs and controlled replay.
- Start with indexed PostgreSQL queries and keyset pagination. Track slow queries, queue age, worker saturation, database pool wait and storage cost. Scale workers when age breaches the target across three consecutive windows. Add read replicas for stale-tolerant reporting only after measured contention. Keep financial reads and immediate post-write lookups on the primary.
- Run the [reference search workload](../16-search-architecture.md) with ten years of history, two concurrent imports or rebuilds on another tenant and emergency booking. Provisional fixture per large tenant: 100,000 customers, 500,000 jobs, 2 million messages and 50 active staff. Run at 1× and 3× for 30 minutes each, then an eight-hour soak. Publish throughput, p95, p99, error rate and cost per 1,000 orders.
- Use separate switches for mailbox ingestion, external sends, payments and OCR. On an isolation breach or unexplained financial discrepancy, stop affected writes and outbound effects, preserve evidence and reconcile before resuming. Migration 0023 permits shared references across units. Rolling back to code that assumes one job per number can mislink records. Prefer a compatible forward fix.

## 5. Proposed scorecard and launch decision

| Measure | Proposed pass threshold | Evidence |
| --- | --- | --- |
| Search and booking | Search p95 under 1 second, booking p95 under 2 seconds at reference load | Cross-tenant load report and traces |
| Availability-zone failure | At most 15 minutes of data loss and 4 hours to recover in the approved region | Timed failover under [33](../33-deployment-architecture.md), including external reconciliation |
| Intake reliability | 99% of new messages visible within 10 minutes under normal provider operation. Zero lost messages after replay | Compare provider manifests to ingestion records, report outage backlog separately |
| Workflow accuracy | Zero wrong-unit automatic links or duplicate financial postings in the test corpus | At least 500 labeled orders including 100 ambiguous or revised cases. Track abstentions and review workload too |
| Customer value | At least 30% reduction in median active handling time with no increase in corrections | Compare matched order types before and after adoption. Report sample size, median and slowest decile |
| Commercial viability | At least two of three pilot firms willing to continue at a quoted price after four weeks | Written feedback, weekly usage, onboarding hours and support cost |

Treat the pilot as directional evidence. If review effort remains high, improve matching and the exception queue before adding integrations. If time savings are strong but billing disputes persist, prioritize approval evidence and reconciliation. Expand into customer portals, accounting exports and recurring-service intelligence based on the measured bottleneck.

**Release rule.** External recovery proofs are mandatory before identifiable customer records or real merchant data. Production requires the full [acceptance contract](../35-acceptance-criteria-master.md), evidence register, approved launch decisions and a named release owner. No performance or commercial target overrides a safety failure.
