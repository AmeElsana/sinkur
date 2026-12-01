# Migration Engine

## 1. Purpose

Move a shop's service history into Sinkur with a verifiable opening position.

## 2. Scope

Assume staged file imports using documented source mappings. Start with one tenant per batch.

## 3. Responsibilities

Admin approves mappings, identity resolution and publication. Import worker records provenance. Dispatch verifies operational samples.

## 4. Functional Requirements

- Stage immutable source references. Validate types, required links, currency and dates. Preview counts, rejects and totals before publishing. Import customer and property identities before assets and dependent work. Publish collectible legacy balances as issued migration opening invoices without fabricated jobs, labeled in reporting.
- Record an extraction freeze watermark. Quarantine source payments and material edits after the freeze until reviewed and merged once into opening totals.
- Match by tenant, source and stable source identity. Quarantine uncertain identities and dependent records. Preserve source facts or label a snapshot as an opening position. Suppress live collection, scheduling and outbound delivery side effects on historical replay.

## 5. Non-Functional Requirements

Checkpoint committed groups and resume safely. Reconcile staged, published, unchanged and rejected counts plus balances by currency. Cut over after a final delta or documented source freeze.

## 6. User Roles Affected

Admin owns publication. Dispatcher flags mismatches. Technician sees only published assigned facts.

## 7. Domain Entities Affected

All eight business entities and TimelineEvent.

## 8. Edge Cases

Same source identity with changed content requires reviewed correction. An invoice balance without payment history stays an opening balance. Post-cutover rollback uses linked corrections and preserves later live work.

## 9. Security Considerations

Tenant-bound staging, restricted raw-file access and sensitive field screening precede publication. Record batch approval and reviewed exceptions.

## 10. Acceptance Criteria

1. Interrupt and rerun a batch with two identically named landlords. Preserve distinct identities and publish each verified job once.
2. Reconcile opening balances to source totals without recording cash receipts or sending notices. Collect on a labeled migration opening invoice without a fabricated job.
3. A payment after extraction freeze quarantines until merged once into opening totals.
4. Unresolved links remain reviewable outside live work.
