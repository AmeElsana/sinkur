# Estimate Engine

## 1. Purpose

Turn field findings into an identifiable offer whose accepted scope survives conversion to work.

## 2. Scope

Assume one service property and currency per offer family. Launch uses itemized labor, material and applicable tax with manually verified rates.

## 3. Responsibilities

Technician supplies facts through assigned work. Office owns price, issuance and verified customer decisions. Domain workflow owns version lineage.

## 4. Functional Requirements

- Capture quantities, units, unit prices, discounts, tax treatment, scope, exclusions, expiry, assets and decision contact. Use decimal amounts, round line net and tax to the currency unit using half-up rounding and sum displayed amounts. Confirm jurisdictional rules before live quoting.
- Issuance freezes terms and recipient. A revision stays Draft until sent. Issuing it supersedes the old Sent version atomically. Record authorized decision maker, channel, version and evidenced decision time. Convert approved scope once.

## 5. Non-Functional Requirements

Preserve readable issued terms and evidence independent of live catalog changes. Enforce deadline at decision time even when an expiry worker is delayed.

## 6. User Roles Affected

Admin and Dispatcher prepare and send. Technician sees relevant authorized technical scope. Customer consent is evidence and confers no staff access.

## 7. Domain Entities Affected

Estimate, Customer, Property, Equipment, Job and TimelineEvent.

## 8. Edge Cases

When acceptance races replacement, only the first valid commitment succeeds. Approved scope changes require separate consent recorded on the job before invoicing differences. Direct service calls need no artificial estimate.

## 9. Security Considerations

Recheck permitted actor and current actionable version. Store supporting documents under version-bound permissions. Denied attempts cannot fabricate customer decisions.

## 10. Acceptance Criteria

1. Changing a part price after issuance leaves the sent total unchanged.
2. Acceptance of a superseded furnace quote is refused.
3. Two conversion requests for the accepted scope yield one job and one conversion.
