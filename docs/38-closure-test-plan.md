# Closure test plan

## 1. Purpose

Turn architecture findings (see [archive/36](archive/36-architecture-gap-analysis.md); resolutions in [37](37-finding-closure-register.md)) into repeatable evidence so [the closure register](37-finding-closure-register.md) can move from **Closed (spec)** to **Closed**.

## 2. Scope

Run in staging with synthetic data per [31](31-testing-strategy.md). Use provider sandboxes for card and email. Do not use production customer data until Critical findings **1** and **2** pass.

## 3. Responsibilities

| Role | Owns |
|---|---|
| Release owner | Schedule, evidence index, register updates, launch sign-off |
| Proposed owner per finding | Executes steps, records pass/fail |
| Engineering | Restore, load, integration proofs |
| Product | Workflow walkthroughs 3–11, 17, 19–21 |

## 4. Evidence record

For each finding ID, append one row:

| Field | Content |
|---|---|
| Finding ID | 1–22 |
| Environment | Staging build id, date |
| Actor | Named person |
| Steps reference | Section below |
| Observed result | Pass / fail + short fact |
| Evidence reference | Ticket, report path, or attachment id |
| Review date | |

Update the Status column in doc 37 to **Closed** only when observed result is Pass and evidence is linked.

## 5. Execution order

```mermaid
flowchart LR
  gateA[Critical_1_and_2]
  gateB[Workflow_3_to_11_17_19_to_21]
  gateC[Launch_12_13_15_16_18_22]
  gateD[Master_35_signoff]
  gateA --> gateB
  gateB --> gateC
  gateC --> gateD
```

1. **Critical gate** — Findings **1**, **2** (block live money and PII-heavy pilot).
2. **Workflow gate** — Findings **3–11**, **17**, **19–21** (can run in parallel by owner).
3. **Launch gate** — Findings **12**, **13**, **15**, **16**, **18**, **22**.
4. **Release** — [35](35-acceptance-criteria-master.md) §10 after all rows are **Closed** or waived with named owner.

Finding **14** (contested recovery) runs in staging with scripted adversarial identities; no production until pass.

## 6. Procedures

### 1 — Post-restore revoked access

1. Grant test user Admin; sign in and obtain a session.
2. Revoke membership inside the documented restore loss window (simulate by revoking on IdP and delaying snapshot).
3. Restore database to a point before revocation in isolated staging.
4. Attempt tenant API access with the old session before general traffic resumes.
5. **Pass:** Access denied; live IdP/revocation check blocks despite snapshot grant.

### 2 — Orphan processor settlement

1. Issue invoice; start collection; confirm settlement in processor sandbox after local attempt is removed from restored DB.
2. Restore to checkpoint without the attempt row.
3. Run reconciliation; attempt new collection without lookup.
4. **Pass:** Collection blocked until lookup links orphan settlement; second charge impossible.

### 3 — Declined additional scope (scenario 2)

1. Run scenario 2 isolation + declined valve and cancel-before-labor variants per register table.
2. **Pass:** Completed + partial invoice + linked new job; cancel variant has no invoice unless call fee authorized.

### 4 — Partial crew diversion

1. Two technicians on one job; divert one offline; release and resume with replacement.
2. **Pass:** Diverted tech bookable; job hold names owner; other reservation released only for diverted tech.

### 5 — On-site overrun

1. Two adjacent confirmed bookings; keep first On site past second window start.
2. **Pass:** Second booking marked at risk; dispatcher follow-up recorded with customer id.

### 6 — Late settlement on terminal attempt

1. Fail attempt; succeed on retry; inject late success on failed attempt (sandbox webhook).
2. **Pass:** Adjudication preserves both attempts; single invoice balance; duplicate charge triggers remedy path.

### 7 — Duplicate cash

1. Technician records partial cash; dispatch submits same receipt.
2. **Pass:** Second entry conflicts; net cash matches one receipt.

### 8 — Collection grant lifecycle

1. Complete job; issue invoice late; partial pay; reassign collection grant; settle remainder.
2. **Pass:** Each technician sees only authorized remainder; grant ends on Paid or revoke.

### 9 — Invoice vs estimate delta

1. Approved furnace estimate; substitute part and extra labor with and without scope-change authorization.
2. **Pass:** Unapproved delta blocked at issue; authorized delta traces to consent event.

### 10 — Delayed estimate acceptance

1. Record evidenced approval before expiry with late office entry; repeat after supersession with only current Sent.
2. **Pass:** Outcomes match evidenced decision time and supersession rules in [08](08-estimate-lifecycle.md).

### 11 — Migration opening invoice

1. Import legacy unpaid balance without job; collect; run period cash report.
2. **Pass:** Collectible migration invoice; reporting labels legacy; no fabricated job.

### 12 — Cutover freeze payment

1. Freeze extraction watermark; pay legacy invoice in source; publish; attempt second collection.
2. **Pass:** Quarantine merge once; totals match; no double collect.

### 13 — Property transfer mixed content

1. Transfer ownership; search, timeline, file retrieval for note/photo containing prior-owner contact.
2. **Pass:** Snippets redacted for new-owner scope; attachment flagged when applicable.

### 14 — Contested Admin recovery

1. Sole Admin deactivated; requester with valid old staff identity vs owner with business evidence.
2. **Pass:** Platform adjudication outcome audited; identity alone cannot gain Admin.

### 15 — Unsynced draft after deactivation

1. Reassign job; transfer drafts; deactivate observer; reconnect device.
2. **Pass:** Observation visible to replacement via transfer or dispatch attestation; no foreign cache leak.

### 16 — Email lost acknowledgment

1. Provider accepts message; drop ack; retry path.
2. **Pass:** Lookup or idempotency prevents duplicate customer send OR dispatch sees Uncertain before resend.

### 17 — Concurrent invoice drafts

1. Two dispatchers prepare draft on same completed job concurrently.
2. **Pass:** One active draft; second receives conflict.

### 18 — Reference tenant load

1. Load tenant A to reference profile in [16](16-search-architecture.md); concurrent import/reindex on tenant B; measure search and booking p95.
2. **Pass:** Meets targets in [32](32-observability-and-monitoring.md); no cross-tenant leakage.

### 19 — Correction at month end

1. Apply two corrections to same visit spanning month boundary; run as-recorded and as-effective reports.
2. **Pass:** Modes match spec; as-recorded snapshot frozen at close.

### 20 — Multi-unit membership

1. Agreement with per-visit default; service two units on different days; renew between visits; repeat with per-asset agreement.
2. **Pass:** Fulfillment counts match agreement unit definition.

### 21 — Archive with Approved estimate

1. Attempt archive with Approved unconverted estimate; then Abandon with reason; retry archive.
2. **Pass:** First rejected; second succeeds.

### 22 — DR scope honesty

1. Run zone-fail restore within approved region; document regional-total scenario as out-of-scope.
2. **Pass:** Meets stated zone RTO/RPO; regional-loss doc explicitly not cited for launch RTO.

## 7. Wrap-up criteria

The architecture review phase is **complete for specification** when:

- Decisions for findings 1–22 appear in docs 01–35 and the register (done).
- This plan is attached to release qualification.

The phase is **complete for launch** when:

- Every finding row in doc 37 is **Closed** with evidence, OR explicitly waived with release owner sign-off.
- Critical findings **1** and **2** are **Closed** before any pilot using real card merchant or identifiable customer exports.
- [35](35-acceptance-criteria-master.md) §10 is checked with evidence references.

## 8. Acceptance criteria

1. Evidence index lists 22 procedures with Pass or documented waiver.
2. A failed Critical finding blocks pilot promotion until retest passes.
3. Release owner can sign [35](35-acceptance-criteria-master.md) §10 using only linked closure evidence and scenario runs.