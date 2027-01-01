# Customer visit invitations

Status: Approved

§13 permission matrix

| Entity | Create | Read | Update | Delete |
|---|---|---|---|---|
| Visit invitation | Office (issue) | Office (list metadata) | Office (revoke) | — |

Only active Admins and Dispatchers in the owning tenant qualify as staff for these actions. Deny technicians. Record denied staff actions including cross-tenant attempts in the actor's security audit without secrets, customer events or target changes. Test each denial and its audit side effects.

Scope is step 1 of [first release](sinkur-first-sellable-release.md). Follow [Tier A](../README.md), particularly permissions §13, history §14 and acceptance §35. No public deployment, reservation, payment or estimate changes.

An admin or dispatcher issues an invitation for a new visit inquiry from an authenticated business. Return a random 32-byte opaque secret once. Store only its SHA-256 digest, UUID, tenant, issuer, issue time, expiry (24 hours), purpose (visit_request), and revocation time. Index digest uniquely and tenant plus ID for management. Staff can list metadata and idempotently revoke only within their tenant. Audit issuance and revocation without secrets in the same transaction.

A separate mobile page receives the secret in a URL fragment, clears it immediately and sends it in a POST body to a dedicated anonymous endpoint. No staff credentials, third-party scripts, caching, referrers or secret logging. Resolve the tenant only from the matching active row using database time. Return only business name, purpose and expiry. Show “Request a visit” and explain that the office must confirm. Invalid, expired and revoked links share one unavailable state. Network failures allow a retry. No customer records or sensitive actions. Future submissions must recheck access transactionally and consume once. Other purposes require separate credentials and recipient verification.

Default off. Allow local synthetic testing on loopback only. Hosted activation requires HTTPS, explicit configured origin, edge throttling, recovery invalidation of outstanding links and release review. Never expose the local launcher. Rollback disables issuance and redemption.

Test tenant isolation, staff roles, purpose mismatch, expiry boundary, revoke/retry, redaction and disabled mode via API integration. Browser @smoke covers staff issue, mobile open, fragment removal and revoked reload via original link. Use fictional data.

## Running the local preview

Use a synthetic launcher profile with LAN disabled. Stop the launcher before rebuilding the web app. From the repository root in PowerShell, run the following commands with installed dependencies.

```powershell
pnpm --filter @sinkur/web build
$env:SINKUR_VISIT_PREVIEW = "1"
node apps/launcher/bin/sinkur.mjs start
```

Startup applies migration 0024. Sign in at the launcher’s localhost address as an Admin or Dispatcher. Open Calendar → Visit invitations → Create invitation. Copy the link while it is visible and open it in a private window on this computer using mobile emulation. The customer page is served from the loopback API at /visit. Its POST to /visit/resolve omits credentials. A separate phone cannot reach this preview. Reopen the original link after revoking it to check the unavailable state.

To turn off access, stop the launcher, clear SINKUR_VISIT_PREVIEW and restart. Disabling the preview suspends access. Revoke live links first if they must stay invalid when reenabled. After a restore keep the feature disabled until all restored links have expired or been invalidated.

## Verification

From apps/api run Vitest with RUN_VISIT_TESTS=1 against a local PostgreSQL database with temporary table privileges. The invitation test uses session-local fixtures. To include Chrome set RUN_VISIT_BROWSER=1 and start a separate loopback Next dev server on port 4632 with API_URL=http://127.0.0.1:4311, DEV_TENANT_ID=11111111-1111-4111-8111-111111111111, DEV_CLERK_USER_ID=office, SINKUR_AUTH_MODE=dev and SINKUR_VISIT_PREVIEW=1. The test supplies the temporary API and staff sessions. Keep browser tracing off for invitation tests.
