# Authentication Architecture

## 1. Purpose

Establish who is acting before evaluating tenant and job permissions.

## 2. Scope

Assume a managed identity provider supporting OpenID Connect, staff invitations and multifactor authentication. Provider selection is a pre-production gate in [35](35-acceptance-criteria-master.md).

## 3. Responsibilities

Identity provider verifies staff. Sinkur manages invitations, active memberships, session revocation and role checks.

## 4. Functional Requirements

- Bootstrap first Admin through verified tenant onboarding. Contested tenant recovery when no active Admin remains requires independent business-ownership evidence and platform adjudication; staff identity alone cannot restore Admin authority. Tenant Admin invites staff with a single role. Invitations are single use, time-limited and bound to the intended identity. Require multifactor authentication for staff and recent verification for role changes, recovery and refund authorization.
- Rotate sessions after sign-in or recovery. Revoke on sign-out or compromise. Revalidate tenant membership on each request against the identity provider and an append-only revocation record. Recovery requires verified identity and invalidates earlier sessions. After database restore, treat provider membership and revocation facts as authoritative over the recovered snapshot until replay completes.

## 5. Non-Functional Requirements

Use short-lived access credentials and bounded renewable sessions. Preserve unsent field observations across reauthentication only under the original identity.

## 6. User Roles Affected

Admin manages invitations and membership. Dispatcher and Technician use individual accounts. Prevent removal or demotion of the last active Admin.

## 7. Domain Entities Affected

Staff identity, Technician, tenant membership, assignments and restricted audit.

## 8. Edge Cases

One staff identity may belong to two shops with different roles. Provider outage blocks new sign-in. Existing sessions remain subject to expiry and live revocation. A membership removed inside the restore loss window stays denied if the provider or revocation log shows removal, even when the snapshot still lists the grant.

## 9. Security Considerations

Protect session material in platform secure storage or secure HTTP-only cookies with request forgery protection as appropriate. Record sign-in, recovery, role changes and denials without credentials.

## 10. Acceptance Criteria

1. An expired invitation cannot grant membership.
2. Recovery invalidates prior sessions.
3. Switching businesses resolves the destination role before returning any work.
4. After restore, a revoked membership remains denied when the provider shows removal.
