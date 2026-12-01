# Observability and Monitoring

## 1. Purpose

Detect when crews cannot receive work or customer balances cease to reconcile.

## 2. Scope

Assume operational telemetry separate from business evidence. Targets are proposed pilot objectives pending measured load.

## 3. Responsibilities

On-call engineer monitors service health. Domain owners investigate workflow invariants. Dispatch receives business exceptions with a recovery action.

## 4. Functional Requirements

- Measure request latency and errors, booking conflicts, queue age, search lag, pending payments, reconciliation differences, delivery failures and backup age. Correlate command, event and provider references.
- Page on confirmed duplicate settlement, tenant isolation failure or missing durable outcome. Escalate pending financial discrepancies to payments owner. For delayed notices, route undelivered commitments to dispatch. Record owner, mitigation, recovery evidence and follow-up.

## 5. Non-Functional Requirements

Proposed monthly core availability is 99.9%. Track search p95 under one second and booking p95 under two seconds at the reference tenant load in [16](16-search-architecture.md), including concurrent import or rebuild on a second tenant. Evaluate rolling error budgets, queue age and sustained saturation separately from expected business conflicts.

## 6. User Roles Affected

Operations staff receive service telemetry under separate grants. Office roles see scoped business exceptions. Technicians see status relevant to their own submissions.

## 7. Domain Entities Affected

Job, Estimate, Invoice, Payment, TimelineEvent and dependent workers.

## 8. Edge Cases

Low overnight traffic may hide an outage. Run synthetic isolated checks. During provider degradation track pending age without converting timeouts to failed payments.

## 9. Security Considerations

Use opaque correlations and sanitized logs. Restrict telemetry access, control retention separately and avoid personal data and secret-bearing payloads.

## 10. Acceptance Criteria

1. A stalled processor worker raises an actionable alert and leaves funds reserved.
2. A delayed notice can be traced from committed schedule change to provider outcome.
3. Synthetic checks produce no real customer communications.
