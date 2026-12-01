# Release Strategy

## 1. Purpose

Introduce changes without interrupting active calls, field visits or pending collections.

## 2. Scope

Assume staged tenant cohorts, reversible feature enablement and compatible changes across at least the current and previous client generation during rollout.

## 3. Responsibilities

Release owner authorizes promotion. Domain owners sign off evidence. On-call owns pause and recovery. Business owner accepts launch-specific decisions.

## 4. Functional Requirements

- Promote the same tested artifact through staging and a pilot tenant cohort. Expand only after observing live workload and checking errors, authorization, balances and delivery lag.
- Expand storage and event readers first, then writers, verify historical compatibility and backfill resumably. Remove obsolete behavior only after old clients and pending work drain. Version event definitions without rewriting their original meaning.

## 5. Non-Functional Requirements

Keep a rollback plan per release. Stop new feature work by cohort while allowing in-flight authorized payment reconciliation. Forward-correct irreversible external effects.

## 6. User Roles Affected

Staff retain existing role bounds in every cohort. A feature flag never grants permissions. Release operators are separate from tenant Admins.

## 7. Domain Entities Affected

All changed entities, issued documents, versioned events, jobs in progress and pending payments.

## 8. Edge Cases

Old mobile drafts can arrive after deployment. Revalidate state and assignment. Reverting application versions cannot retract sent quotes, confirmed funds or consent.

## 9. Security Considerations

Restrict production promotion and flag changes. Record approver, artifact identity, cohort, decision and outcome. Keep test providers isolated.

## 10. Acceptance Criteria

1. Pilot rollback leaves approved offers readable and pending settlements reconcilable.
2. Old clients can complete compatible requests or receive an actionable conflict.
3. A single isolation failure halts rollout and initiates incident review.
