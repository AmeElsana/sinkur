# Payment Lifecycle

## 1. Purpose

Track each collection attempt against one issued invoice and apply confirmed funds exactly once.

## 2. States

Pending, Succeeded, Failed, Canceled, Partially refunded, Refunded

## 3. State Definitions

Pending awaits a definitive outcome. Succeeded confirms collection. Failed means the attempt definitively failed. Canceled means collection was stopped before settlement. Partially refunded has some net funds remaining. Refunded has none.

## 4. Allowed Transitions

Start as Pending. Pending → Succeeded, Failed or Canceled on confirmed outcome. Cash may be confirmed immediately on receipt. Succeeded → Partially refunded or Refunded on confirmed return of funds. Partially refunded → Refunded when the remainder is returned. Additional partial refunds retain Partially refunded while funds remain.

## 5. Forbidden Transitions

Only listed transitions are allowed. Retrying a Failed payment creates a separate attempt. Never infer Failed from a timeout, refund more than net receipts or collect on a Draft or Void invoice.

## 6. User Permissions

- **Admin** — Collect, reconcile, request cancellation and authorize refunds.
- **Dispatcher** — Initiate collections, record cash receipts, reconcile status and retry definitive failures with customer authorization.
- **Technician** — Collect authorized amounts for assigned work and record cash received. Refer refunds and discrepancies to the office.

## 7. Edge Cases

Reserve pending amounts against the collectible balance. Concurrent collections cannot exceed the unreserved balance. Check an uncertain outcome before retrying. Repeated confirmations apply once. A pending or failed refund leaves net receipts unchanged. Confirmed processor reversals reduce net funds using the same balance rules as refunds and retain a distinct reversal reason. Adjudicate late settlement on a terminal attempt without erasing the prior outcome; issue refund or credit when required. Each cash attempt accepts one settled receipt; duplicate cash submission conflicts.

## 8. Audit Trail Requirements

Retain invoice, amount, currency, method category, external or cash receipt reference, outcome times and reasons. Record refund requests and results separately. Exclude full card details and security codes. Record who acted, role or system source, effective time, recording time, prior and resulting state, and linked records. Append corrections while preserving original entries.

## 9. Timeline Events Generated

Collection started, succeeded, failed, canceled, refund requested, refund failed, refund confirmed and processor reversal confirmed. Show each event once on the customer timeline with the relevant property and work reference.

## 10. Acceptance Criteria

Given a timeout, the attempt stays Pending and reserves its amount. Given a definitive decline, the reservation is released. A successful retry followed by a duplicate confirmation credits the invoice once and preserves both attempts. Late success on a Failed attempt after adjudication updates balance once without erasing the failed attempt. A second cash entry for the same receipt conflicts.
