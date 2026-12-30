# Revenue recovery
The office revenue recovery view (/revenue-recovery) detects completed jobs with no linked non-void issued invoice, separates drafts, and labels historical work as uncertain: it may already have been billed outside Sinkur. No unbilled amounts are guessed. Native review links open the job/customer/invoice. Importing a historical completion never creates a bill.

Outstanding balance = sum of invoice line amounts minus prior opening paid amount minus successful payments. Draft and void invoices are excluded; currencies remain separate. An overdue label requires a due date explicitly verified by a dispatcher against source terms. Due date edits are recorded on the customer timeline. UTC calendar date defines overdue (strictly past due).

Sent estimates are flagged after a configurable 1–365 day threshold from the known recorded send or most recent recorded outside follow-up. Preexisting sent estimates with no send timestamp are labeled unknown, rather than assuming creation date. Follow-up only records a user-confirmed action that actually occurred; there is no automated email, texting, billing or external contact.

API: GET /v1/tenants/:tenantId/revenue-recovery?thresholdDays=7; PATCH /v1/tenants/:tenantId/revenue-recovery/invoices/:invoiceId/due-date with {dueDate:"YYYY-MM-DD"|null}; POST /v1/tenants/:tenantId/revenue-recovery/estimates/:estimateId/follow-up with {followedUp:true}. Dispatcher/admin membership required; all lookups tenant-bound.
