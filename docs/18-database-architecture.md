# Database Architecture

## 1. Purpose

Keep current work, financial obligations and their history consistent through concurrent actions and recovery.

## 2. Scope

Assume a shared PostgreSQL transactional store, private object storage for bytes and derived read models for analytics. Start with one modular application and a separate worker process.

## 3. Responsibilities

Each domain owns its writes. The transaction coordinator commits dependent domain outcomes, timeline facts, required audit evidence and durable delivery work together.

## 4. Functional Requirements

- Use tenant-scoped stable identities and validate every relationship. Preserve issued versions, event-time labels, ownership dates, decimal currency amounts and timezone-aware instants.
- Serialize competing balance reservations, estimate decisions and schedule allocations. Reject stale revisions. Store source occurrence identity so repeats return the original outcome. Deliver external effects after commit through a transactional outbox.

## 5. Non-Functional Requirements

Use indexes for tenant and operational access paths. Keep long imports and reports off interactive transactions. Enable encrypted backups and point-in-time restore per [33](33-deployment-architecture.md).

## 6. User Roles Affected

Staff use domain actions only. Admin has the same lifecycle restrictions as other actors. Infrastructure operators use separately audited access.

## 7. Domain Entities Affected

All domain entities, assignment history, timeline, restricted audit and delivery work.

## 8. Edge Cases

A processor result can arrive before a worker resumes. Reconcile using attempt identity. Restore must rebuild derived indexes without initiating new charges or emails. Before tenant traffic resumes after restore, reconcile identity provider membership and append-only revocations against the snapshot. Block collections on invoices with uncertain merchant state until processor lookup matches or creates the missing attempt.

## 9. Security Considerations

Enforce tenant-qualified references and database row policies alongside application authorization. Separate runtime, migration and backup privileges.

## 10. Acceptance Criteria

1. Two simultaneous attempts against the last $100 reserve at most $100.
2. A failed commit leaves no business change or published event.
3. Rebuilding a timeline after restore preserves identity, attribution and order.
