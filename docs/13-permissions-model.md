# Sinkur Permissions Model

## Decision rules and assumptions

1. A tenant is one service business. Each active staff member has one role per tenant. Customers, property managers and processor confirmations can supply evidence or trigger a documented workflow. They receive no staff privileges.
2. An action requires active tenant membership, a grant in the matrix, access to the specific record and fields, and a valid lifecycle action. Deny any action that fails a check or lacks an explicit grant. Apply the same rules to individual actions, imports, bulk actions and delayed requests.
3. Tenant ownership, customer ownership of a property, and technician assignment serve different purposes. The tenant owns its operational records. Customer ownership identifies the service relationship. Assignment gives each named crew member limited access to one job. Creating a record, taking a payment or having worked at an address grants no continuing access.
4. Office staff means Admin and Dispatcher. Their operational read scope covers their selected tenant. Technician scope covers the current assignment, including relevant service history for the specific assets and site. Hide unrelated jobs, other properties, other customers’ contacts, account-wide balances and internal financial notes.
5. Completion closes field edits. Dispatch may grant, retain or transfer an explicit collection assignment on a completed job for an issued or partially paid invoice. It covers only the remaining due amount, receipt and collection outcome and ends on full settlement, explicit revoke or reassignment of collection responsibility. Partial payment reduces the grant to the remainder. Cancellation ends field and collection access. A callback or new job needs its own assignment.
6. The existing lifecycles govern state changes. This document assumes Admin control of membership terms, verified property ownership changes, staff grants and financial corrections. Historical records, including abandoned drafts, are retained. Routine staff roles have no hard-delete grant. Any separately mandated retention or erasure process requires its own policy.

## Permission matrix

Each cell names all staff roles permitted for that operation. “Office” includes both office roles. All reads and actions inherit the scope above. An update grant covers only the actions described. A dash means no staff role has permission.

| Entity | Create | Read | Update | Delete |
|---|---|---|---|---|
| Visit invitation | Office (issue) | Office (list metadata) | Office (revoke) | — |
| Visit request | Invitation holder | Office | Office with scheduling permission (decisions, access, delivery previews) | — |
| Booking change | Verified recipient with scoped link | Office or verified recipient (own appointment and calendar only) | Office with scheduling permission | — |
| Customer | Office after identity and contact check | Office. Technician sees assigned contact details | Office maintains contacts. Admin alone corrects identity, resolves duplicate matches, archives or reactivates under lifecycle rules | — |
| Property | Office links a verified service location to a customer | Office. Technician sees assigned address, access instructions and relevant site history | Office maintains address and access facts. Admin records verified ownership changes prospectively and preserves the former service relationship | — |
| Equipment | Office registers assets at a property. Assigned Technician can identify an asset first found on site or installed during the job | Office. Technician sees relevant asset identity and service history | Office maintains asset details and corrects links. Assigned Technician records observations, serial numbers, installation and retirement on the job. Disputed identity or location goes to dispatch | — |
| Estimate | Office creates a Draft or linked revision | Office. Technician sees authorized technical scope for assigned work | Office edits drafts, sends, withdraws and records evidenced customer decisions. Technician supplies measurements through the job. Issued versions retain their original terms | — |
| Job | Office records one property's authorized request from a call, accepted estimate or covered membership occurrence | Office. Assigned Technician sees scope, schedule, instructions and relevant notes | Office schedules, releases, reassigns, cancels and records verified field actions. Assigned Technician records travel, arrival, holds, resumption, findings, labor, materials and completion within scope | — |
| Invoice | Office prepares Draft for completed billable work | Office. Technician sees amount collectible for assigned work | Office edits drafts, issues and sends copies. Admin alone authorizes corrections and voids eligible invoices. Confirmed transactions determine balance | — |
| Payment | Office or collection-authorized Technician initiates an authorized attempt or records actual cash received against an issued invoice | Office sees amount, status and receipt references. Collection-authorized Technician sees only the relevant collection outcome and receipt | Office reconciles with evidence. Admin alone requests cancellation or authorizes refunds. Technician records cash receipt at collection. Processor outcomes and confirmed cash determine settlement | — |
| Membership | Admin records customer agreement, covered properties and assets, effective dates and entitlements | Office. Assigned Technician sees applicable coverage and exclusions | Admin changes, renews or ends terms with evidence and effective date. Dispatcher schedules covered jobs. Job completion records a covered occurrence once | — |
| TimelineEvent | Generated by the authorized source action. No direct staff creation | Office sees tenant operational events. Technician sees only events and fields accessible in the current job or collection scope | — | — |

## Role responsibilities and escalation

| Role | Allowed actions and ownership | Forbidden actions | Escalation |
|---|---|---|---|
| Admin | Exercises the matrix grants across the tenant. Grants and revokes tenant staff roles and resolves ownership, coverage and financial exceptions | Cannot act for another tenant, invent customer consent, overwrite history, force a payment outcome or bypass a lifecycle guard | Obtain evidence from the customer, technician or processor as appropriate. Leave unresolved actions pending review. Another active Admin must remain before the last Admin can be removed or demoted |
| Dispatcher | Coordinates tenant-wide service work, including records another employee created. May act on a technician's verified field report while preserving attribution | Cannot grant roles, transfer property ownership, change membership terms, archive customers, void invoices or authorize refunds | Send identity disputes, contract changes and financial corrections to Admin with record, reason and evidence. Obtain customer authorization for expanded scope before scheduling it |
| Technician | Performs field actions on explicitly assigned jobs and collections within assigned scope. The tenant retains notes and receipt history when the assignment ends | Cannot self-assign, change schedule or prices, approve estimates, issue invoices, authorize refunds or browse the customer portfolio | Send reassignment, scope changes, cancellation, billing discrepancies and contested asset details to dispatch. For work beyond an emergency authorization, record the condition and hold before proceeding |

An escalation is a request for review. The authorized reviewer performs the action under their own identity. A customer decision must still come from a verified decision maker. Emergency work permits documented verbal authorization within its limit and follows the usual assignment rules.

## Multi-tenant considerations

Check tenant membership and role in the selected business for every operation. Customer, property, equipment, job and financial references must belong to that tenant and to the applicable service relationship. The same address, phone number, employee or external payment reference can occur in multiple businesses.

Apply scope to searches, counts, timelines, attachments, receipts, notifications, exports and linked history. A read grant alone does not authorize a bulk export. Reject foreign references without revealing whether a record exists. Validate processor and import activity against the originating tenant before applying changes. Place ambiguous matches in review without crediting funds or assigning records.

Recheck authority when applying a queued action. Revocation, reassignment or a tenant switch invalidates earlier authority. Dispatch can review late field notes and append verified facts with the original observer and time. A trusted processor may still settle a previously authorized attempt after a technician loses access.

## Audit trail requirements

Record successful changes, role and assignment changes, privileged reads of audit evidence, denied actions, escalations and their outcomes. Capture tenant, actor, effective role or system source, action, target, decision, reason, effective and recording times, and relevant assignment. For changes, preserve prior and resulting values or states, consent or confirmation references and the person on whose report an action was recorded.

Keep audit evidence append-only. Corrections reference the original entry. Restrict audit review to tenant Admins. Dispatchers and Technicians use scoped operational timelines. A denied action produces an audit entry without changing the target or publishing a customer event. Each accepted lifecycle event appears once, including on retry. Exclude credentials, security codes and full payment card details from both histories.

## Future role expansion

Define each new role through explicit entity actions, field visibility, tenant and assignment scope, escalation authority and audit obligations. For example, a billing specialist could receive invoice issue and payment reconciliation grants without job reassignment or refund authority. New roles and actions start with no grants. Review each proposed grant against the existing lifecycle restrictions and test both permitted and denied cases before assigning the role. Record who approved the change and when it takes effect.

## Acceptance criteria

1. An employee who is Admin for business A and Technician for B can administer A. In B they see only assigned work. A foreign record reference, search or timeline reveals no data from A.
2. A technician assigned to one landlord's furnace can read its service history and record a newly found unit at that site. They cannot browse the landlord's second property or transfer an asset between sites.
3. Dispatch can open a burst-pipe job within recorded verbal authorization. The technician cannot approve additional work. Dispatch can record separately verified consent.
4. Reassignment immediately ends the former technician's access through that assignment. A queued completion from that person is rejected and audited. Historical labor attribution survives.
5. Dispatch can send a revised estimate and record acceptance of the current version. Neither dispatch nor Admin can approve a superseded version or edit an issued price.
6. A technician with an explicit collection assignment can take an authorized payment after completion. They cannot reopen the job, change the invoice or refund the receipt. A duplicate confirmation settles the attempt once.
7. Dispatch can schedule a covered maintenance occurrence and read its entitlement. A requested coverage extension goes to Admin. The technician sees coverage applicable to that visit.
8. Dispatch can flag a duplicate customer. Only Admin can resolve identity or archive an eligible customer. An outstanding invoice blocks archival for Admin as well.
9. An Admin can review and authorize an eligible refund. A Dispatcher request alone leaves the balance intact. Audit evidence preserves both actors and the confirmed outcome.
10. Attempts by any staff role to hard-delete any matrix entity, directly append a timeline event or edit a historical event are denied. An authorized correction adds a traceable entry and preserves the original.

## Local receipt pilot
For fictional records only, office staff with billing.finalize may attest to verified posted ACH, wire and cleared check deposits or cash, then reconcile invoices. See [receipt controls](designs/offline-payments-v1.md). Email evidence alone cannot settle a balance.
