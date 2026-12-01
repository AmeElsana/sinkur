# Reporting and Analytics

## 1. Purpose

Explain service throughput, commitments and cash with reproducible measures.

## 2. Scope

Assume tenant-scoped operational reports derived from typed events and opening balances. Start with workload, estimate conversion, membership fulfillment, outstanding invoices and net collections.

## 3. Responsibilities

Domain owners define facts. Reporting maintains versioned measures, freshness and reconciliations. Office staff investigate through scoped source timelines.

## 4. Functional Requirements

- Count open jobs by latest valid state at cutoff. Attribute schedule workload to assigned windows. For estimate conversion, divide distinct issued offer families converted to jobs by distinct issued families in the selected issuance cohort, stating the conversion cutoff.
- Count fulfilled membership occurrences once per agreement rules: default one scheduled visit equals one occurrence; when the agreement defines per-asset entitlement, count each covered asset in the period separately. Compute outstanding balances from issued charges and confirmed adjustments. Calculate net collections from confirmed receipts less confirmed returns by currency. Exclude imported opening positions from period cash.

## 5. Non-Functional Requirements

Show effective period, tenant timezone, recording cutoff, metric definition and last processed point. Replay corrections deterministically. Isolate reporting load from dispatch writes.

## 6. User Roles Affected

Admin and Dispatcher read tenant operations. Technician sees only assigned work facts. No general report export grant is assumed.

## 7. Domain Entities Affected

Estimate versions, Job, Membership, Invoice, Payment, Customer, Property, Equipment and TimelineEvent.

## 8. Edge Cases

A later refund affects its effective period. A late correction can restate earlier figures. Reports declare mode: as-recorded uses recording-time order; as-effective uses business effective time. Month-end close freezes as-recorded snapshots. Chain corrections without erasing prior entries.

## 9. Security Considerations

Apply current authorization before grouping, drilldown and totals. Keep audit-only facts and restricted identities out of reports.

## 10. Acceptance Criteria

1. A $450 receipt and $50 refund produce $400 net and $50 outstanding on the original $450 invoice.
2. Two quote versions converted once yield one converted family.
3. A rescheduled membership job yields one fulfillment.
