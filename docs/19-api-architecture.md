# API Architecture

## 1. Purpose

Give office, field and integration clients one authoritative path for reads and business actions.

## 2. Scope

Assume versioned HTTPS JSON requests with resource reads and explicit commands for meaningful transitions. Bulk operations run asynchronously.

## 3. Responsibilities

Boundary validates identity, tenant, request and freshness. Domain modules decide permission, evidence and lifecycle. Workers report durable operation outcomes.

## 4. Functional Requirements

- Require action identity on retryable writes, scoped to caller, tenant and intent. Invoice draft creation for the same job uses a shared billing intent so concurrent dispatchers conflict instead of overlapping charges. Same identity with different input yields conflict. Reauthorize access to replayed results. Require expected revision for mutable records.
- Return stable outcomes for validation, authentication, denial, missing resources, conflict, throttling and pending operations. Provide permitted next steps and correlation reference. Use bounded cursor pagination and explicit field allowlists.

## 5. Non-Functional Requirements

Bound payload sizes and page sizes. Apply per-tenant budgets. Support additive changes within a version. Preserve old clients during rollout per [34](34-release-strategy.md).

## 6. User Roles Affected

Admin and Dispatcher issue authorized office commands. Technician sends assignment-scoped updates. System integrations have narrow explicit grants.

## 7. Domain Entities Affected

All eight business entities and read-only TimelineEvent.

## 8. Edge Cases

A timeout after commit may safely repeat the same command. Conflicting offline updates require review. Historic timestamps never override current authority.

## 9. Security Considerations

Derive tenant from verified membership and selected context. Recheck references and permissions on every read, write and asynchronous execution. Foreign identities receive a non-disclosing response.

## 10. Acceptance Criteria

1. A repeated job completion returns one committed outcome and timeline event.
2. A stale quote revision conflicts without overwriting approval.
3. A technician cannot edit invoice charges through bulk or direct commands.
