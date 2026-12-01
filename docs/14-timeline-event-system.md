# Sinkur Timeline Event System

## 1. Purpose

An authorized office user must be able to reconstruct the recorded customer relationship from the timeline alone, from intake and service authorization through field work, settlement and later callbacks. Each significant business action generates a durable event when its outcome takes effect. Significant actions include decisions, communications that establish a commitment, changes in scope or responsibility, field findings, financial outcomes and corrections. Existing lifecycle and permission rules govern which actions may take effect.

One action can establish several facts. A successful collection generates a Payment outcome and an Invoice balance change. Both share the same action reference. Each appears once wherever relevant. Recording the business outcome and preserving its events are one completion condition. An interruption must be recoverable without repeating the customer charge, losing history or publishing a change that never took effect.

## 2. Event categories

Use stable categories across entities, including Created, Updated, Linked, Assigned, Scheduled, Approved, Rejected, Completed, Paid, Failed, Canceled, Corrected and Imported. Give each event a specific business type. For example, an estimate decision has category Rejected and type Estimate declined. A denied staff permission belongs in the restricted audit trail. Add types for new significant actions as part of defining the action.

| Primary entity | Facts the timeline must preserve |
|---|---|
| Customer | Intake, contact or billing changes, verified identity corrections, duplicate resolution, archive and reactivation. Preserve the customer identity used for each service request. |
| Property | Site registration, customer link, address or access changes and verified ownership transfer with effective date. Preserve the location and service relationship in effect at the time. Record that a sensitive access instruction changed without copying entry codes. |
| Equipment | Identification, installation, location corrections, inspections, measurements with units, faults, repairs, replacement and retirement. Identify each affected unit and distinguish the retired asset from its replacement. |
| Estimate | Draft and material edits, offer sent, revised offer issued, supersession, approval, decline, withdrawal, expiry, abandonment, scope-change authorization and job linkage. For each issued version preserve scope, equipment, terms, price, currency, deadline and recipient. Capture who decided, when and by which channel. |
| Job | Opening and authorization source, scope and limits, schedule and window changes, assignment and release, travel, arrival, holds and next action, resumption, findings, labor, materials, completion, cancellation and linked callback. Record why work stopped and what remained outstanding. |
| Invoice | Draft, material edits, issue, delivery or follow-up, partial or full settlement, restored balance, void and replacement. Preserve issued charges, tax, currency, terms, due date and balance changes. |
| Payment | Attempt started, confirmed cash receipt or processor outcome, failure, cancellation, refund request and outcome, and reversal. Preserve amount, currency, method category, attempt reference and related invoice. An unresolved timeout leaves the attempt pending. |
| Membership | Agreement recorded, coverage changed, renewal, end, visit entitlement scheduled and fulfillment. Preserve effective dates, covered sites and units, exclusions, occurrence identity and authorizing terms at the time of service. |

## 3. Event structure

The following information is required for every event. Where a fact applies only to certain actions, the requirement arises when that action occurs.

| Required information | Meaning |
|---|---|
| Identity and vocabulary | Stable event identity, tenant, primary entity type and identity, category, specific type and definition version. Preserve the original meaning when terminology changes. |
| Relationship context | Customer identity and all applicable property, equipment, job, membership occurrence, estimate version, invoice and payment attempt references. Preserve event-time labels and relationships so later renaming or transfer leaves the account intelligible. |
| Attribution and origin | Source class, identifiable user or process, role at action time for staff, and source action reference. Capture the original observer, customer decision maker or processor confirmation when another party records the fact. |
| Time and order | Effective time, recording time and time-zone context. Preserve a stable recording order for ties. Flag approximate or unknown historical dates explicitly. |
| Business meaning | Plain-language account plus consistently named business facts. Record initial material values at creation and prior and resulting values for changes. Include outcome, applicable reason, amount and currency, quantities and units, consent limits, next action and evidence reference as relevant. A link to a mutable record cannot substitute for these facts. |
| Lineage and access | Shared action identity, triggering event or corrected event when applicable, source occurrence identity for retry recognition, and the scope and sensitivity needed to apply current read permissions to every field. |

## 4. Event sources

- **User actions.** Generate events from accepted operational actions. When dispatch records a plumber's field report, retain both the dispatcher who recorded it and the plumber who observed it.
- **System actions.** Record the rule or trusted external confirmation that produced a result, such as an invoice balance recalculation following settlement. Link each consequence to its cause.
- **Automated processes.** Identify the process and the business occurrence, such as the deadline of a particular estimate version. A repeated run recognizes the same outcome. An offer already accepted cannot subsequently expire.
- **Migration events.** Preserve source system, source record or event identity, import batch, known original actor and time, and import time. Import supported historical facts individually when available. For a snapshot, mark the first known state as an imported opening position and disclose missing history. Resolve ambiguous customer or tenant matches before publication. Reimporting the same source fact adds no duplicate.

## 5. Visibility rules

Apply the current tenant, record and field grants in [the permissions model](13-permissions-model.md) whenever events are read, searched, counted or used in reports.

| Role | Timeline access |
|---|---|
| Admin | Tenant-wide operational history and separately authorized audit review. Staff cannot directly create, edit or delete timeline entries. |
| Dispatcher | Tenant-wide operational history needed to coordinate work and billing. Restricted audit evidence remains Admin-only. |
| Technician | Current assignment's service scope, site instructions, relevant asset history and field findings. An explicit collection assignment permits only the relevant collectible amount, receipt and outcome. Release, reassignment, cancellation or settlement ends the corresponding access under the permissions model. |

Apply field restrictions to summaries, evidence links and search matches as well as event details. Omit events whose existence would reveal restricted activity. Reading a property history conveys no entitlement to a prior owner's contact or billing details.

## 6. Timeline aggregation rules

| Timeline | Inclusion rule |
|---|---|
| Customer | Include direct events and all operational events for that customer's service relationships at event time, across sites and simultaneous jobs. Keep historical work and later refunds with the originating customer after a sale. Record the end and start of ownership for the respective customers. |
| Property | Include changes to the site and work, assets, coverage and charges explicitly attributable to it. An account-wide contact change stays on the customer timeline. |
| Equipment | Include the unit's history and service facts explicitly referencing it. A visit affecting two units appears once for each affected unit. A property-wide invoice alone establishes no asset-specific charge. |
| Job | Include the request, authorization or approved offer version, applicable membership occurrence, visits, field findings, financial consequences and callback links. Show the relationship to a follow-up while preserving separate work histories. |

Aggregate by stable event identity. Multiple paths from a payment through its invoice and job yield one payment event per timeline. Default chronology uses effective time, with causal predecessors first for ties and stable recording order thereafter. Keep late entries and corrections identifiable by recording time. Support a recorded-order reading for questions about what the office knew on a given date. An unknown historical time remains visibly undated.

## 7. Retention rules

Retain operational history through archival, role changes, equipment retirement, completed work and membership termination. Preserve the facts and version meanings needed to read old events. Routine roles have no purge authority. The foundation specifies no fixed retention period. Any mandated erasure or expiry follows a separately approved policy covering events, evidence, search copies and reporting copies. Record the authorized disposition and any resulting history gap to the extent that policy permits.

## 8. Audit requirements

Link every accepted event to its source action and audit evidence. Preserve the original entry when correcting a fact. Append a correction identifying the original, verified replacement value, reason, reviewer and times. A later refund is a new financial outcome with its own effective date. Distinguish it from a correction to a mistaken historical entry.

Denied actions, privileged audit reads and access decisions generate restricted audit evidence. A declined offer or failed charge is a customer-facing business outcome in the sense that it affects the customer's transaction and belongs in authorized operational history. Exclude passwords, entry codes, card security codes and full card numbers from both histories. Check for missing consequences, duplicate occurrences and conflicting confirmations during reconciliation. Recover verified missing facts with their true effective and recording times.

## 9. Search and filtering requirements

Support tenant-scoped searches by customer, address, equipment identifier, job, estimate version, invoice, payment reference and permitted narrative text. Combine filters for effective or recorded date range, entity, event type or category, actor, source, state, outcome and related assignment. Historical labels remain searchable within the reader's scope. Apply authorization before returning suggestions, snippets, totals or grouped results.

Reporting uses typed facts, stable identities and event definitions. Count an estimate conversion once per accepted scope, maintenance fulfillment once per occurrence and collections once per confirmed payment. Calculate net collections using confirmed receipts less confirmed returns of funds, grouped by currency. An Invoice paid event measures invoice settlement and contributes no additional cash receipt. Use effective time for operational periods and recording time for historical knowledge cutoffs. Reports declare as-recorded or as-effective mode explicitly. Apply linked corrections when restating results without erasing originals, and identify imported opening positions separately from activity during the period.

## 10. Acceptance criteria

1. Using only a customer's events, a dispatcher can identify each service address and unit, reconstruct the quoted and authorized scope and price, follow assignments and visit outcomes, and reconcile invoices, payments and outstanding obligations without opening current records.
2. A landlord's furnace replacement and simultaneous leak repair appear separately by site. The customer timeline shows each event once. A later sale preserves the old customer's authorization and the new customer's ownership start.
3. A direct emergency call records the caller, verbal authorization limit, affected property and any later scope approval. Its history is complete without an estimate.
4. Issuing a revised quote records both supersession and the new offer. The accepted version and its historical terms remain identifiable after a customer or asset is renamed.
5. A failed $450 attempt followed by successful collection and a duplicate processor notification produces two attempt histories, one $450 receipt and one invoice settlement. A subsequent confirmed $50 refund leaves $400 net collected and restores $50 due.
6. Reassignment preserves the former technician's observations and ends access through that assignment. Hidden events produce no matches or counts in the former technician's searches. Another tenant cannot discover them by reference.
7. A rescheduled covered visit fulfills its membership occurrence once. Completing a linked callback preserves both job histories. Reporting can distinguish maintenance fulfillment from billable installation.
8. A late correction preserves the original statement, observer, action time, correction and recorder. A query limited by recording time can reproduce what was known before the correction.
9. Reimporting an opening balance with no transaction history leaves one identified opening position. An office reader can see the history gap, and the import period's cash receipts exclude that balance.
10. After an interrupted settlement workflow is recovered, its Payment and Invoice events are both present and linked. A rejected staff attempt to void the invoice appears only in the restricted audit trail.
