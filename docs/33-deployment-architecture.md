# Deployment Architecture

## 1. Purpose

Run interactive workflows and background work with a recoverable production boundary.

## 2. Scope

Assume a single approved region, multiple availability zones, managed PostgreSQL, private versioned object storage, durable work delivery and independently scalable application and worker processes.

## 3. Responsibilities

Platform owner manages environments, secrets, backups and restoration. Application owner manages compatibility, health and worker recovery.

## 4. Functional Requirements

- Separate development, staging and production identities, data and provider credentials. Deploy one versioned application artifact in request-serving or worker mode. Drain active workers safely and resume from committed checkpoints.
- Back up records, evidence files and configuration. Restore to an isolated environment, reconcile identity authority and funds against external facts and append-only revocations, rebuild derived views, then resume live integrations deliberately. Require processor lookup before allowing new collection on any invoice affected by restore.

## 5. Non-Functional Requirements

Proposed pilot recovery objectives are at most 15 minutes of data loss and four hours to restore service after an availability-zone failure within the approved region. Total regional loss is out of launch scope until a secondary approved region is documented. Measure from a simulated zone failure and account for externally settled funds outside the restored checkpoint.

## 6. User Roles Affected

Tenant roles operate only through authorized services. Platform operators have restricted infrastructure access. Emergency access expires and is audited.

## 7. Domain Entities Affected

All tenant records, audit, event history, files, derived stores and outstanding work.

## 8. Edge Cases

Loss of one zone triggers failover within the approved region. A restored worker must not resend a paid invoice receipt or collect a second time. Document regional-loss response separately; do not cite launch RTO for regional totals without an approved destination.

## 9. Security Considerations

Encrypt transport, backups and stored data. Isolate networks, version configuration and verify secret recovery independently. Production backups cannot seed routine testing.

## 10. Acceptance Criteria

1. Zone failover preserves committed booking state.
2. Isolated restoration meets agreed objectives and verifies object digests and balances.
3. Restarting workers drains committed tasks once in business terms.
