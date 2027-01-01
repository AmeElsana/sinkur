# Digital estimate acceptance

Status: Awaiting human approval

[Review findings and resolutions](reviews/digital-estimates-v1.md)

Local synthetic preview under SINKUR_VISIT_PREVIEW only. Follow [Tier A](../README.md), [estimate lifecycle](../08-estimate-lifecycle.md), [permissions](../13-permissions-model.md), [acceptance](../35-acceptance-criteria-master.md), [design system](../20-design-system-spec.md), [invitation isolation](connect-access-v1.md). No payment, scheduling, outbound delivery or public hosting. Completion summaries follow field completion separately.

## Authority and evidence

Only active owner-business Admins and Dispatchers with office access and local sessions may prepare, issue, supersede, withdraw, revoke, inspect evidence and receive questions. Deny technicians. Audit denied authenticated attempts in actor business without target events. Only the verified decision maker may view, question or decide the specific version. Require recorded independent callback verification of authority and contact before issuance. Provide a separate one-time-displayed link and separate PIN via independent channel. Rate limit attempts, revoke after five wrong PINs, expire access in 24 hours or at deadline if earlier. Store only secret and PIN digests with PIN bound to secret. Rotate on reissue. Use isolated no-store mobile page with fragment cleared immediately, no credentials, referrer or third parties. Never log credentials or form data.

## Storage and workflow

Migration 0026 adds tenant-scoped digital terms, access and append-only events linked by tenant, estimate and version. Keep legacy estimates usable without retroactive conversion or fabricated evidence. No legacy approval or send may bypass digital protections. Lock the tenant estimate before every transition including legacy actions. Use unique version and decision constraints. Validate tenant, customer, property and unit match on issue and decision. Use database time for expiry. Expired offers cannot be decided online. Offline grace evidence, abandonment and corrections remain separate reviewed office workflows.

At apps/web/app/(office)/estimates/[id] prepare a draft or replacement locally. POST under /v1/tenants/:tenantId/estimates/:estimateId/digital/{issue,rotate,revoke,withdraw} with expected version. Issue snapshots exact business, verified recipient, property, unit, assets, required scope, price in USD cents, exclusions, optional lines, deadline and terms. Validate lengths, bounded positive prices and checked sums. Only issuing the replacement supersedes the previous offer in the same transaction. Declined and expired versions may seed new drafts. Never revise approved work. GET digital returns office history and current version without credentials. Label simulated delivery.

In apps/api/src/routes/v1/digital-estimates.ts serve /quote and POST /quote/{review,question,decide}. Use secret and PIN in request body, expected version, named signer, explicit consent for approval, decision and selected optional IDs. Display full terms, optional choices off by default, recalculated total, clear approve/decline controls and question form. Questions preserve Sent. Confirmation states that work remains unscheduled. Reject expired, withdrawn, superseded, revoked or mismatched offers uniformly. Record actor, channel, effective and recorded times, version, choices including declined extras, final cents and prior/result states. Atomically create one unscheduled job with authorized scope only on approval, link job, append evidence and customer/job history. Identical authenticated retry returns the receipt only. Conflicting decisions fail. Decline creates no job.

## Verification

Use disposable PostgreSQL schema per [booking](online-booking-v1.md). Add apps/api/test/integration/digital-estimates.test.ts and apps/web/e2e/digital-estimates.spec.ts @smoke. Verify revision versus acceptance race, double approval and legacy bypass, tenant and role denials, expired and revoked access, PIN limits, tampered totals, question, refusal, optional choices, history, stale links, rollback and mobile layout. Disable feature to suspend access. Keep hosted recovery and real data gates closed.

## Review clarifications

The synthetic pilot supports fixed-price work only. Each base or optional line has a description, labor or materials category, quantity one, unit per item, integer USD unit price, no discount and zero tax. Half-up cents equal the supplied integer cents. Approved total is base plus the sum of selected optional lines, calculated by the server. Reject duplicate or unknown choices, overflow and altered totals. Preserve the original offer independently of accepted pricing.

POST digital/save persists one linked Draft with a monotonic version and predecessor reference. Updates require the current draft revision. POST digital/discard withdraws that Draft. Both append versioned evidence and customer history. The prior Sent version stays actionable until replacement issuance. Approval withdraws any pending replacement in the same transaction. On read or action under the estimate lock, materialize elapsed deadlines as Expired once with the deadline as effective time. Each lifecycle event writes one customer timeline entry with estimate, property, version and any linked job.
