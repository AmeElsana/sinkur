# Invoice Lifecycle

## 1. Purpose

Bill a customer for documented completed work and track the collectible balance.

## 2. States

Draft, Open, Partially paid, Paid, Void

## 3. State Definitions

Draft permits review. Open is issued with the full balance due. Partially paid has a positive balance below its issued total. Paid has zero balance. Void permanently cancels an invoice.

## 4. Allowed Transitions

Create a Draft for a completed billable job, or for a labeled migration opening balance without a field job. Bill only performed authorized scope when the job documents declined follow-on work on the same visit. Keep at most one active Draft per job; concurrent preparation conflicts. Default invoice lines to the approved estimate; each line beyond it requires linked scope-change authorization. Draft → Open on issue with positive total, billing contact, terms and due date. Draft or Open → Void with reason and no pending transactions or net receipts. Open → Partially paid or Paid when funds succeed. Partially paid → Paid on final collection. Confirmed reversals or refunds recalculate Paid or Partially paid to Partially paid or Open as the balance requires.

## 5. Forbidden Transitions

Only listed transitions are allowed. Issued charges are fixed. Never mark an invoice Paid manually or because a collection started.

## 6. User Permissions

- **Admin** — Review, issue, void and authorize corrections.
- **Dispatcher** — Prepare and issue invoices from completed scope, send copies and follow up on overdue balances.
- **Technician** — Submit job findings and billable materials. Read collection amount on assigned work.

## 7. Edge Cases

Overdue is a due-date condition on outstanding balances. A covered maintenance visit may close with no invoice. A canceled visit with no performed authorized scope does not originate an invoice. A completed visit after declined additional scope invoices only the performed authorized lines and references the job authorization on issue. Prevent duplicate billing of the same work. Correct issued charges by settling pending attempts, refunding net receipts if needed, voiding and issuing a linked replacement. Keep original billing details after property ownership changes.

## 8. Audit Trail Requirements

Retain line items, taxes, totals, currency, due date, job reference, issue recipient, correction reason and balance before and after each settlement. Record who acted, role or system source, effective time, recording time, prior and resulting state, and linked records. Append corrections while preserving original entries.

## 9. Timeline Events Generated

Invoice drafted, issued, partially paid, paid, balance restored, voided and replacement issued. Link balance events to the payment that caused them. Show each event once on the customer timeline with the relevant property and work reference.

## 10. Acceptance Criteria

A failed attempt leaves an issued $500 invoice Open. A successful $200 collection leaves $300 due. Collecting the remaining $300 marks it Paid. Refunding $100 restores $100 due. A migration opening balance issues and collects without a field job. Two dispatchers cannot hold two active Drafts on the same job.
