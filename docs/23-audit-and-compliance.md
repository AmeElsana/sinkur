# Audit and Compliance

## 1. Purpose

Preserve attributable evidence of actions, access decisions and corrections.

## 2. Scope

Cover tenant operational evidence and restricted security audit. Assumption: launch jurisdiction, contractual retention and approved erasure policy require owner review before production.

## 3. Responsibilities

Domain owners capture decisions. Tenant Admin reviews authorized evidence. Security owner investigates incidents. Business owner approves retention and disposition with appropriate review.

## 4. Functional Requirements

- Capture actor, role, tenant, target, action, decision, reason, effective and recorded time, source, prior and resulting material facts and correlation. Link consent and processor evidence.
- Record denial, escalation, privileged access, role changes and review of audit evidence. Publish customer timeline events only for accepted operational facts. Append corrections with reviewer and original reference.

## 5. Non-Functional Requirements

Keep audit append-only with restricted writers, independent integrity checks and recoverable backups. Fail closed on sensitive actions if required evidence cannot be preserved.

## 6. User Roles Affected

Admin reviews tenant audit. Dispatcher and Technician access only operational timelines in scope. Operations access follows documented exceptional grants.

## 7. Domain Entities Affected

All entities, staff grants, source actions, TimelineEvent and evidence files.

## 8. Edge Cases

For an authorized erasure, inventory operational, derived and backup copies, honor documented holds, preserve permitted disposition evidence and reapply restrictions after restore. No routine hard delete.

## 9. Security Considerations

Minimize captured data. Exclude credentials, full card data, security or site entry codes. Separate audit review from observability. Log access to supporting evidence.

## 10. Acceptance Criteria

1. A denied refund yields a restricted denial and no customer event.
2. A correction preserves the original and reviewer.
3. A restore exercise respects the current disposition register and demonstrates evidence integrity.
