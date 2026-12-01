# Estimate Lifecycle

## 1. Purpose

Document the exact scope and price a customer can authorize for one property.

## 2. States

Draft, Sent, Approved, Declined, Expired, Withdrawn, Superseded, Abandoned

## 3. State Definitions

Draft is editable. Sent is a fixed offer awaiting decision. Approved records acceptance. Declined records refusal. Expired passed its stated deadline. Withdrawn was recalled. Superseded identifies an offer replaced by a later version. Abandoned records an operator decision that approved scope will not be performed.

## 4. Allowed Transitions

Create as Draft. Draft → Sent after validating customer, property, scope, price and validity deadline. Draft or Sent → Withdrawn on recall. Sent → Approved or Declined on verified customer decision before expiry. Sent → Expired at its deadline. Approved → Abandoned with Admin reason when the customer will not convert. To revise a Sent offer, prepare a linked Draft and move the old Sent version to Superseded when the replacement is sent.

## 5. Forbidden Transitions

Only listed transitions are allowed. Never change a sent price in place, accept an expired version, or turn an approved version back into a draft.

## 6. User Permissions

- **Admin** — Prepare, send, withdraw and record evidenced customer decisions.
- **Dispatcher** — Same estimate actions as Admin. Confirm decision maker, channel, version and time before recording approval.
- **Technician** — Supply measurements and scope on assigned work. Route pricing and approval to dispatch.

## 7. Edge Cases

Only the current Sent version is actionable. Binding approval uses evidenced customer decision time when the decision maker, channel and version are verified, including within a documented evidence grace after the stated deadline when the offer was still current when the customer decided. After supersession, only the current Sent version may approve. If acceptance arrives before replacement issuance, retain the approval and require separately authorized changed scope. A declined or expired offer can seed a fresh linked Draft. Approval permits job creation. Repeat conversion of the same scope returns the linked job.

## 8. Audit Trail Requirements

Keep each issued scope, asset list, price, deadline, delivery recipient, decision evidence and version lineage. Record who acted, role or system source, effective time, recording time, prior and resulting state, and linked records. Append corrections while preserving original entries.

## 9. Timeline Events Generated

Estimate drafted, sent, withdrawn, superseded, approved, declined, expired, abandoned, scope change authorized and job linked. Identify the version on every event. Show each event once on the customer timeline with the relevant property and work reference.

## 10. Acceptance Criteria

Given a revised furnace quote, approval via the previous version is refused after replacement. Approval of the current version preserves its price and creates at most one job for the same conversion.
