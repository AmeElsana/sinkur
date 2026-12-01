# Search Architecture

## 1. Purpose

Find the correct customer, address or unit during a service call.

## 2. Scope

Assume relational full-text and normalized identifier search at launch. Include all operational entities and authorized event history.

## 3. Responsibilities

Domain modules own search facts. Search ranks candidates and checks live access before returning any field.

## 4. Functional Requirements

- Rank exact work references and serial numbers first, then phone, address and name matches. Present distinguishing property and unit details. Support archived records by explicit filter.
- Support the combined event filters, effective and recording dates, historical labels and unknown dates defined in [14](14-timeline-event-system.md). Use stable paging with an identity tie-breaker.

## 5. Non-Functional Requirements

Proposed target is p95 under one second for first results at the published reference tenant load: ten years of operational history, two concurrent imports or index rebuilds on another tenant in the same region, and simultaneous emergency booking. Monitor indexing lag. Exact lookup after a committed write reads current facts.

## 6. User Roles Affected

Office roles search their tenant. Technicians search current job scope and relevant asset history.

## 7. Domain Entities Affected

Customer, Property, Equipment, Estimate, Job, Invoice, Payment, Membership and TimelineEvent.

## 8. Edge Cases

Two units may share a model and two customers may share a phone. Return both permitted candidates. Searching a former address must preserve event-time ownership. After verified property ownership transfer, redact prior-owner contact details from snippets shown to roles scoped to the new service relationship.

## 9. Security Considerations

Apply authorization before ranking visible suggestions, counting, highlighting or caching. Never index entry codes, payment credentials or restricted audit material.

## 10. Acceptance Criteria

1. After reassignment a stale search entry yields no technician result, snippet or count.
2. Exact serial search distinguishes two furnaces at one address.
3. A historical address search finds the authorized original work after sale.
