# Master Acceptance Criteria

## 1. Purpose

Provide one release decision for the complete call-to-payment workflow and its supporting architecture.

## 2. Scope

Use [01](01-vision.md), [02](02-product-design-manifesto.md), [05](05-domain-model.md), and [07](07-customer-lifecycle.md)–[14](14-timeline-event-system.md) as the product contract. Documents 15–34 specify delivery behavior. Tier labels: [README](README.md). Where a design convenience conflicts with lifecycle or role restrictions, the lifecycle and permissions govern.

## 3. Responsibilities

Release owner maintains results by scenario, version, tenant, role and evidence reference. Product validates trade workflows. Engineering verifies recovery, isolation and performance. Open decisions below require named owner sign-off.

## 4. Functional Requirements

- Run every scenario in [12](12-business-scenarios.md) plus the acceptance cases in each numbered specification. Record observed outcomes, failures, owner and retest. Require all lifecycle, authorization, settlement and recovery invariants to pass before promotion.
- Assumptions for launch are a modular application, managed relational database, private file storage, one region, one card processor plus cash, email and in-app notices, one operating currency per tenant and limited offline capture.
- Open decisions before live use: business and compliance owners select launch jurisdictions, tax validation, retention, erasure and residency policy. Platform and security owners approve region, identity and delivery providers, session limits, resource budgets and verified recovery targets. Payments owner validates merchant onboarding, processor capabilities and reconciliation procedures. Product and operations approve pilot workload and service objectives. Record decision, date, evidence and affected specifications.

## 5. Non-Functional Requirements

Exercise isolation under load using the reference tenant profile in [16](16-search-architecture.md) and restore a representative tenant with pending external effects, including post-restore identity reconciliation and processor lookup before collection. Record p95 timings for dispatch and search. Validate field usability with the supported device and network conditions. Pilot RTO applies to availability-zone failure within the approved region unless a secondary region is approved.

## 6. User Roles Affected

Exercise all three roles, a multi-tenant employee, a revoked session, an outgoing technician, an authorized collection assignment and scoped service identities.

## 7. Domain Entities Affected

Customer, Property, Equipment, Estimate, Job, Invoice, Payment, Membership, Technician and TimelineEvent.

## 8. Edge Cases

Resolve completion versus collection through an explicit post-completion collection assignment. Treat a timeout as Pending. Resolve an incomplete migration with a labeled opening position. Direct emergency work requires recorded consent within limits. When the customer declines additional scope after authorized work is performed, complete the job, invoice performed authorized scope only, retain declined scope on the customer timeline and use a new linked job for follow-on work. Cancel before performance produces no invoice unless an authorized call fee applies.

## 9. Security Considerations

Any cross-tenant disclosure, unsupported financial change, lost authorization evidence or missing required audit record blocks release. Preserve restricted test evidence separately from tenant timelines.

## 10. Acceptance Criteria

1. Planned HVAC installation and estimate revision: issue two versions, accept only the current terms, convert once and identify the replaced unit.
2. Emergency plumbing and multi-property service: dispatch within verbal limits, record added consent, complete authorized isolation with declined valve replacement by invoicing performed scope and linking a new job for the valve, and cancel before labor without an invoice; complete one property while the other remains On hold.
3. Maintenance and return visit: fulfill one covered occurrence without a new bill under the agreement's visit-or-asset rule, preserve a completed job and link a subsequent callback.
4. Reassignment and payment failure: transfer unsynced drafts before deactivation when possible, revoke outgoing access, retry only after definitive failure, adjudicate late settlement on terminal attempts and reconcile confirmed funds once without duplicate cash entry.
5. Reconstruct the relationship from authorized timeline facts, reconcile net cash independently and verify zero foreign matches across search, files, reports and notifications.
6. Demonstrate migration replay, offline conflict handling, backup restoration and cohort rollback. Attach results for documents 15–34. Complete [38](38-closure-test-plan.md) and mark every row in [37](37-finding-closure-register.md) Closed with evidence (Critical 1–2 mandatory before real merchant or identifiable customer data). Close remaining launch decisions in §4 before production sign-off.
