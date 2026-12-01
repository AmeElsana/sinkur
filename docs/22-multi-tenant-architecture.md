# Multi-Tenant Architecture

## 1. Purpose

Keep every shop's customers, operations and evidence isolated.

## 2. Scope

Assume one service business per tenant, shared regional infrastructure, one selected tenant per request and one role per staff member per tenant.

## 3. Responsibilities

Identity validates membership. Domain and storage layers enforce references. Workers, search, files and reporting inherit verified tenant context.

## 4. Functional Requirements

- Provision a tenant identity, timezone, operating currency, verified Admin and isolated connector configuration. Bind every job, asset and financial link to the same tenant.
- Prefix cache, work queue, deduplication and object namespaces by tenant. Revalidate context on replay. Suspend interactive access during offboarding while retaining records and reconciling existing authorized settlements.

## 5. Non-Functional Requirements

Apply fair queue scheduling and per-tenant resource budgets. Test one tenant under heavy import while another schedules an emergency call using the reference tenant load defined in [16](16-search-architecture.md).

## 6. User Roles Affected

Admin administers their business. Dispatcher coordinates its work. Technician's tenant grant is further limited by current assignment.

## 7. Domain Entities Affected

All domain entities and derived artifacts including counts, attachments, audit, reports and notifications.

## 8. Edge Cases

Same phone, address or provider reference can occur across tenants. Restore one tenant in an isolated environment, reconcile identity authority and its history before scoped recovery.

## 9. Security Considerations

No operational role has global access. Exceptional support access requires a separate approved, expiring, tenant-specific grant and audit. Ordinary staff grants cannot delegate it.

## 10. Acceptance Criteria

1. Foreign identifiers return no existence signal across reads, writes or files.
2. Switching tenant clears cached results and pending work remains bound to its original tenant.
3. One shop's import cannot publish a second shop's invoice.
