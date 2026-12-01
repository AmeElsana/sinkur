# Payment Processing

## 1. Purpose

Collect the amount owed once and explain every resulting balance change.

## 2. Scope

Assume one hosted/tokenized card processor plus recorded cash at launch. One attempt applies to one issued invoice and currency. Processor selection is open.

## 3. Responsibilities

Sinkur owns reservations and invoice balances. Processor confirms card outcomes. Office reconciles discrepancies. Financial corrections require Admin authority.

## 4. Functional Requirements

- Validate authorization, eligible invoice and available amount. Persist Pending attempt and reserve funds before external submission using a stable attempt reference. Verify confirmations and reconcile unknown submissions by lookup before any retry. After restore or unknown local state, require a processor lookup by invoice and tenant reference before a new attempt. Block collection when lookup shows an orphan settlement until adjudication links or refunds it.
- Apply confirmed outcome, release reservation, update balance and preserve linked Payment and Invoice facts together. Definitive failure permits a new authorized attempt. Track refunds separately and reserve refundable amount against competing requests. Only confirmed returns change net receipts.

## 5. Non-Functional Requirements

Reconcile outstanding attempts on a schedule and after outages. Prioritize uncertain funds for office review. Replays and out-of-order notifications must converge on verified processor facts.

## 6. User Roles Affected

Admin authorizes refund or cancellation request. Dispatcher collects, reconciles and retries with consent. Technician collects only assigned authorized amounts.

## 7. Domain Entities Affected

Invoice, Payment, Job, Customer and TimelineEvent.

## 8. Edge Cases

A confirmed receipt after archival stays on the original account. Pending cancellation or refund does not free money prematurely. Record confirmed cash with received amount and receipt reference. One authoritative cash receipt per cash attempt identity; reject a second entry for the same receipt. Never infer a decline from timeout. Late processor success on a terminal Failed or Canceled attempt requires Payments adjudication, links both external receipts, updates the invoice once and prescribes customer remedy when a duplicate charge occurred.

## 9. Security Considerations

Keep card capture with the provider. Scope credentials and verification to the tenant merchant account. Store safe references only. Recheck live invoice bounds for concurrent collections.

## 10. Acceptance Criteria

1. Two workers processing the same confirmation produce one receipt.
2. Timeout keeps funds reserved until reconciliation.
3. A $50 confirmed refund against a paid $450 invoice restores $50 due without reopening the job.
