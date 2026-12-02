# Testing Strategy

## 1. Purpose

Prove lifecycle, authorization and recovery behavior before exposing customer work.

## 2. Scope

Assume synthetic HVAC and plumbing fixtures with two businesses, shared names, two properties, multiple assets and concurrent jobs.

## 3. Responsibilities

Domain engineers own transition and invariant tests. Integration owners own contract tests. Web owners maintain Playwright `@smoke` suites per [designs/playwright-smoke-v1.md](designs/playwright-smoke-v1.md) for each office route change. Release owner collects reproducible scenario evidence.

## 4. Functional Requirements

- Cover every allowed transition and representative invalid transitions, each role and field scope, reassignment, archived records and deny-by-default additions.
- Exercise all eight [business scenarios](12-business-scenarios.md) through normal client entry points. Verify records, linked events, audit, notifications and reports. Inject duplicate deliveries, races, timeouts, mid-commit failure and offline reconnect.
- Run representative provider sandbox contracts and restore/replay exercises with outbound delivery isolated.
- Execute every procedure in [38](38-closure-test-plan.md) before promotion; attach evidence to [37](37-finding-closure-register.md).

## 5. Non-Functional Requirements

Keep tests deterministic with controlled clocks, deadlines, daylight-saving changes and repeatable load. Baseline pilot peak from measured dispatch, search and collection traffic before launch.

## 6. User Roles Affected

Use separate Admin, Dispatcher and Technician identities per tenant plus limited service identities. Test role loss while work is queued.

## 7. Domain Entities Affected

All eight operational entities, Technician, TimelineEvent, audit and derived outputs.

## 8. Edge Cases

Include migrated opening balances, canceled partial work, superseded quotes, covered visits and late refund after customer archival.

## 9. Security Considerations

Use synthetic personal and payment data. Include negative visibility checks on suggestions, counts, old file links and notification previews.

## 10. Acceptance Criteria

1. A build with a duplicate receipt, cross-tenant count or illegal state transition fails release qualification.
2. Eight scenarios yield expected work histories.
3. Restore rehearsal reproduces balances without calling a live provider.
4. All architecture findings in doc 37 reach Closed status per doc 38, with Critical 1–2 before real merchant or customer pilot data.
