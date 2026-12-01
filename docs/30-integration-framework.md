# Integration Framework

## 1. Purpose

Connect external services without giving them authority over unrelated operational records.

## 2. Scope

Assume narrow adapters for identity, payments and messaging. New integrations require explicit capabilities and tenant consent.

## 3. Responsibilities

Domain owners define inbound commands and outbound facts. Adapters translate identifiers, verify counterparties and manage delivery. Operations owns failed delivery review.

## 4. Functional Requirements

- Bind installation, credentials, scope, external references and checkpoint to one tenant. Verify inbound origin and freshness, recognize repeats, then apply ordinary domain guards.
- Dispatch committed outbound facts through the outbox. Retry transient failures with bounded backoff and jitter. Quarantine unresolved or conflicting messages with a reason. Replay under the original occurrence identity. Messaging integrations must pass lost-acknowledgment acceptance before production use. Payment integrations must support settlement lookup for restore and adjudication.

## 5. Non-Functional Requirements

Version contracts additively, record provider correlation and monitor queue age by connector. Isolate slow connectors so dispatch remains available.

## 6. User Roles Affected

Admin authorizes tenant connections as an explicit launch assumption. Dispatcher handles permitted business exceptions. Technician has no connector administration grant.

## 7. Domain Entities Affected

Payment, Invoice, Estimate, Job, Customer, delivery evidence and TimelineEvent as granted per integration.

## 8. Edge Cases

Disconnection stops new outbound submissions. Reconcile previously authorized pending funds through verified provider evidence. Conflicting external tenant mappings require review.

## 9. Security Considerations

Use scoped service credentials, rotation, signed callbacks where supported and encrypted secrets. No general staff impersonation. Reauthorize queued user-directed effects at execution.

## 10. Acceptance Criteria

1. Replaying a verified callback settles once.
2. An invalid or ambiguous merchant reference changes no tenant record.
3. A messaging outage delays delivery while scheduling remains usable.
