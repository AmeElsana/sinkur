# Phase 2 — Office-confirmed online booking

Status: Approved

[Review record](reviews/online-booking-v1.md)

Follow [Tier A](../README.md), [dispatch](../26-dispatch-system.md), [invitations](connect-access-v1.md), [first release](sinkur-first-sellable-release.md). Local synthetic preview only under the existing flag. Hosting, public website intake and real delivery require separate release review.

## Request and decision

Use the existing isolated /visit page. Ask for name, email, phone, service address including optional unit, service type, description and one or two future preferred windows in the configured business IANA zone. Show the zone and pending status. Validate lengths, contact formats and windows server-side, reject ambiguous or nonexistent times and cap submissions at 8 KiB. Rate limit by source and invitation. Preserve edits on recoverable errors.

POST /visit/requests rechecks digest, purpose, database expiry and revocation under row lock. Insert a tenant-owned request with unique invitation ID, normalized fields, timestamps, version and pending state. Exact retry returns the same pending receipt without personal data. Different reuse fails. No automatic customer, property, job or reservation. Never log form fields or secrets.

Permission matrix addition for §13 upon approval: only active owning Admin and Dispatcher with office access list and review requests in Calendar. Scheduling additionally requires scheduling permission. No staff delete. Customers can submit only through scoped links. Audit denied attempts in actor tenant, never write target events. Office may decline with reason or confirm after verifying contact, address and unit, linking an eligible matching tenant job via existing customer/property intake. Respect authorization, urgency, skills and travel review. Intake alone cannot transition jobs. Explicit office confirmation schedules work as defined below.

## Confirmation and changes

Lock request, job and appointment as applicable. Validate tenant, state, expected versions, active technician and availability. Serialize same-business technician bookings across manual and request routes. Reject active overlaps with 409 while allowing adjacent windows. Atomically save confirmed appointment, request state, audit, job history and unique notification outbox entry. Retry cannot duplicate any record.

Use a separate revocable expiring single-purpose credential delivered to the verified recipient for appointment details, calendar download and requesting a change. Bind to appointment version and tenant. A change request leaves the original reservation intact. Office acceptance atomically replaces it in place with version and overlap checks. Declining a change keeps the original. Invalidate stale links. Generate confirmations, declines and change notices in a local delivery preview only. Show pending delivery and retry state. Never claim an email was sent.

## Acceptance

API integration and mobile @smoke cover one request through confirmation, calendar export and rescheduling. Include invalid input, retries, revoked/expired credentials, time zones, cross-business attempts, technician denial, stale decisions, concurrent overlap, cancellation, retained original on failure, outbox replay and secret redaction. Use fictional records. Rollback disables preview and preserves history.

## Implementation contract

- Migration 0025 and packages/db/src/schema/booking.ts add visit_requests, booking_access, booking_changes, booking_audit and booking_outbox. Use tenant plus ID foreign keys, unique invitation consumption on request, one open change per appointment, expected appointment version, and unique tenant/event/version/recipient outbox key. No backfill. Existing conflicts require office review before confirmation. The shareable website link and spam controls for anonymous website traffic remain outstanding before hosted launch.
- apps/api/src/routes/v1/booking.ts and apps/api/src/routes/v1/visit-page.ts implement POST /visit/requests with secret, name, email, phone, address (street, unit, city, region, postalCode), service, description and windows (local date, start, end). Inputs are strings except the address object and window array. Return only a pending receipt. Render review in apps/web/app/(office)/calendar. Follow [UI](../20-design-system-spec.md).
- Under /v1/tenants/:tenantId/booking-requests use GET for paginated list and GET /:id for details. POST /:id/{confirm,decline,accept-change,decline-change,cancel} accepts expected integer versions, reason for rejection or cancellation, and for scheduling a job UUID, ISO start/end and technician IDs. Return status, current version and appointment ID if assigned. Respond 409 with current authorized state for stale decisions. Show current and proposed windows together and retain inputs on conflicts.
- Pending becomes declined or confirmed. Explicit confirmation schedules an authorized Unscheduled or On hold job per §09. Reserve every crew member atomically across assignment, appointment and booking paths using ordered technician locks. Keep job identity on changes. For linked appointments route manual edits through these same rules. On release revert Scheduled to Unscheduled. On cancellation apply §09 limits. On reassignment keep Scheduled. Hold active work with notes before replacement. Every slot change closes pending proposals, invalidates old access and queues the revised notice. Never cancel a job merely for declining an inquiry.
- Only owning Office with scheduling permission decides changes, cancels, and uses POST /:id/{issue-access,revoke-access,retry-delivery} or GET /:id/delivery-preview. Verify recipient via recorded callback to independently confirmed contact before granting access. Preview uses synthetic contacts only. Show secret once on issuance, store digest only, rotate on retry and expire after 24 hours. Keep links and secrets out of outbox and logs. Verified recipients alone may POST secret to /visit/{details,calendar,changes} for minimal confirmed window and business name, ICS or pending change receipt respectively. Changes include windows and expected version. Use invitation fragment handling, no-store, credential omission, revocation, rate limits and identical unavailable errors on all three endpoints.
- Extend apps/api/test/integration/booking.test.ts and apps/web/e2e/booking.spec.ts with isolated synthetic fixtures per [invitation verification](connect-access-v1.md). Run vitest run test/integration/booking.test.ts and playwright test booking.spec.ts. Race manual and request paths, test DST, each denial audit and cancellation invalidation.

## Local walkthrough

1. Follow [preview setup](connect-access-v1.md#running-the-local-preview) with a fictional business, LAN disabled and migration 0025 applied. Set SINKUR_TIME_ZONE to the business IANA zone on the API or use the local computer zone. The preview is invite-only on this computer.
2. From Calendar create a visit invitation. Open the copied URL in a private mobile-sized window. Submit contact details, address, service, description and one or two preferred windows. Keep the original link for retry only.
3. Refresh Calendar. Under Booking requests expand the pending request. Existing authorized jobs match by tenant, customer email and complete service address including unit, ignoring case and surrounding whitespace. For a new customer use the existing intake workflow to verify the customer, property and authorized job before refreshing. Intake never opens work automatically.
4. Select the job, technician(s) and final time in the displayed zone. Verify scope, urgency, travel and skills before confirming. An overlapping active reservation returns a conflict. Manual job assignments without an explicit end use the dispatch duration or a 60-minute default. Each confirmed crew member gets one linked Calendar entry. Manage linked entries from Booking requests.
5. Preview the email. No delivery provider is called. After verifying the recipient by independent callback, create a separate 24-hour link. Copy it before leaving. Retry preview records a retry and rotates the link for confirmed visits. The plain link never enters the email queue.
6. Open the confirmed link on the same computer to download an ICS file or propose a change. Refresh the office queue and compare both times. Accepting a change or using POST /:id/reschedule invalidates previous links. Create a new link for the revised time. Declining a change keeps the current visit. Cancel visit releases a Scheduled job to Unscheduled and closes pending changes. Any subsequent job cancellation follows the existing job lifecycle.

## Repeatable checks

With the same web fixture setup as [invitation verification](connect-access-v1.md#verification), use RUN_BOOKING_TESTS=1 and RUN_BOOKING_BROWSER=1 from apps/api and run Vitest on test/integration/booking.test.ts. The test requires a local PostgreSQL account with schema creation privileges. It replays migrations in a randomly named schema, uses two synthetic jobs, invokes the browser test and removes that schema. The service on loopback port 4311 runs only during the test. Use separate runs for invitation and booking browser fixtures.

Local testing does not cover hosted throttling, external email delivery, real customer records or restoration invalidation. Keep those release gates closed.
