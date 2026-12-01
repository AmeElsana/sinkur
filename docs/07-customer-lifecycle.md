# Customer Lifecycle

## 1. Purpose

Keep one service history for the person or organization that authorizes work, across addresses, assets and concurrent jobs.

## 2. States

Active, Archived

## 3. State Definitions

Active accepts new work. Archived retains history and is excluded from routine intake.

## 4. Allowed Transitions

Create as Active after identifying the customer and a contact method. Active → Archived requires all jobs completed or canceled, estimates resolved, withdrawn or moved to Abandoned, invoices settled or void, and no pending payments, refunds or active memberships. An Approved estimate without a job blocks archive until conversion, Withdrawn, Declined or Abandoned with reason. Archived → Active requires a verified new request or correction.

## 5. Forbidden Transitions

Every unlisted transition is forbidden. Never archive merely because one job ended. Archiving cannot delete history.

## 6. User Permissions

- **Admin** — Create, correct, archive and reactivate customers.
- **Dispatcher** — Create and update contacts, properties and asset details. Flag duplicates for Admin review.
- **Technician** — Read contact and site details for assigned work. Record asset observations. Refer ownership or billing corrections to dispatch.

## 7. Edge Cases

A shared address or phone number alone cannot establish identity. For a property sale, retain historical authorizations under the original customer and verify the new owner before opening new work. After verified ownership transfer, redact prior-owner contact details from mixed-content search snippets and flag attachments that may contain prior-owner personal data for review. Imported records retain their source and unresolved matches go to review. A refund arising after archival remains linked to the original account.

## 8. Audit Trail Requirements

Record contact and ownership corrections, source of imported history, archive checks and reactivation reason. Record who acted, role or system source, effective time, recording time, prior and resulting state, and linked records. Append corrections while preserving original entries.

## 9. Timeline Events Generated

Customer created, details corrected, property linked, asset identified, customer archived, customer reactivated. Related work appears under its originating property. Show each event once on the customer timeline with the relevant property and work reference.

## 10. Acceptance Criteria

Given two properties with open jobs, completing either job leaves the customer Active and the other job untouched. An archive request with a balance due is rejected. Reactivation restores access to the same history.
