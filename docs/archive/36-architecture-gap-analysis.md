# Architecture gap analysis

**Archive only.** This independent review predates policy write-back. For current decisions use [37-finding-closure-register.md](../37-finding-closure-register.md) and the affected lifecycles. Do not feed this file to Goldfish or implementation agents as an active contract.

## 1. Restore can resurrect revoked access

- **Severity** — Critical
- **Description** — Recovery allows a 15-minute data-loss window and calls for reconciling external funds and dispositions. It gives no source of truth for a tenant role revocation, technician reassignment or support-grant expiry committed after the recovery point.
- **Affected documents** — 18 §5, 21 §4, 22 §8, 23 §8, 33 §§4–5
- **Why it matters** — A staff member retaining a valid identity-provider session could pass a live check against a restored, obsolete Admin membership and retrieve another shop’s records after removal from that shop.
- **Recommended resolution** — Require a restore exercise that removes an Admin inside the loss window and establishes how authority is verified before tenant access resumes.

## 2. An uncertain charge can outlive its local attempt

- **Severity** — Critical
- **Description** — A charge can settle externally after the latest recoverable database checkpoint. Recovery requires reconciliation but prescribes no completeness test for finding a merchant transaction whose local attempt and reservation were both lost.
- **Affected documents** — 18 §§4–5, 28 §§4–5, 33 §§4–5
- **Why it matters** — An invoice can reopen for collection while the original charge exists only at the processor. Deduplication by the lost attempt identity offers no protection against a fresh attempt.
- **Recommended resolution** — Define acceptable evidence of complete merchant reconciliation, its recovery cutoff and who can authorize collection to resume. Rehearse loss of the entire local attempt.

## 3. Canceled partial work has no billable path

- **Severity** — High
- **Description** — Cancellation is allowed after work starts and is terminal. Only completed jobs can originate invoices. The instruction to review partial work gives no authorized transition or record for billing the portion already performed.
- **Affected documents** — 09 §§4–7, 10 §§4–5, 12 scenario 2
- **Why it matters** — A plumber who isolates a leak before the owner declines replacement can leave dispatch choosing between forfeiting authorized labor and recording an inaccurate completion.
- **Recommended resolution** — Settle the expected job, invoice and authorization history for one partially performed, canceled call before accepting either lifecycle.

## 4. An offline crew cannot reliably hand off an active job

- **Severity** — High
- **Description** — Active reassignment requires a hold. A hold from On site can resume directly On site, but the rules do not say whether a held technician's reservation persists or when that technician becomes bookable. Dispatch may record a verified report, but no rule identifies the owning crew if only part of a multi-person crew leaves.
- **Affected documents** — 09 §§4–7, 12 scenario 7, 25 §§4–8, 26 §4
- **Why it matters** — The emergency queue can show a specialist as free while they are still at a site, or block an available specialist for the rest of the window.
- **Recommended resolution** — Resolve reservation ownership at hold, partial crew release and resumption. Trace a two-person visit with one technician diverted.

## 5. Actual overruns escape the overlap guarantee

- **Severity** — High
- **Description** — The overlap guard checks booked windows. Actual travel and arrival are separate, with no precedence rule when a technician is still On site at the next appointment's start.
- **Affected documents** — 09 §§2–4, 26 §§4–5, 35 §10
- **Why it matters** — Two bookings can pass every check even though one person cannot honor both commitments. The effect compounds during emergency displacement.
- **Recommended resolution** — Decide which commitment dispatch treats as at risk and who owns customer follow-up in an overrun test with two already-confirmed windows.

## 6. Canceled or failed attempts cannot absorb a contradictory settlement

- **Severity** — High
- **Description** — Failed and Canceled attempts have no outgoing transitions. The integration policy quarantines conflicting messages, but no adjudication result is defined if provider reconciliation proves an earlier terminal classification wrong after a retry collected funds.
- **Affected documents** — 11 §§3–7, 28 §§4–8, 30 §8
- **Why it matters** — A customer can be charged twice while only one receipt appears on the invoice. Leaving the second confirmation quarantined does not reconcile the merchant balance.
- **Recommended resolution** — Specify the expected financial history and accountable reviewer for a late confirmed settlement on a terminal attempt, including an already-paid invoice.

## 7. Cash custody is unreconciled

- **Severity** — High
- **Description** — Recording a technician's cash receipt immediately settles the invoice. Reconciliation is described for processor funds, but no rule addresses duplicate entry by dispatch, a disputed amount, or the difference between a recorded receipt and cash handed to the office.
- **Affected documents** — 11 §§4,6,8, 13 permission matrix, 28 §§4–8, 24 §4
- **Why it matters** — Two people recording one partial cash receipt can credit the same invoice twice without exceeding its balance. Net collections then exceed cash received.
- **Recommended resolution** — Determine the authoritative identity and evidence for a physical receipt and how the office adjudicates a discrepancy without rewriting the customer's history.

## 8. Collection assignment authority is incomplete

- **Severity** — High
- **Description** — The model allows dispatch to retain a collection assignment on completion. It does not define authority to grant one later, its lifetime for a partially paid invoice, or which concurrent assignee may collect the remainder.
- **Affected documents** — 13 decision rule 5 and permission matrix, 25 §§4–6, 28 §6
- **Why it matters** — An invoice issued after the crew finishes can strand an otherwise authorized doorstep collection or keep a former crew member able to view a debt indefinitely.
- **Recommended resolution** — Resolve the grant and expiry rules for delayed invoice issue, partial settlement and crew handoff. Require an explicit expected access result at each step.

## 9. Accepted price can diverge from issued charges

- **Severity** — High
- **Description** — Estimate issuance freezes price and tax. Invoice issuance uses completed work, yet no rule says which price controls when installed quantity, rate, tax or a separately authorized change differs from the accepted version.
- **Affected documents** — 08 §§4,8, 09 §7, 10 §§4,8, 27 §4
- **Why it matters** — A correct immutable estimate and a correct invoice state transition can still produce an unsupported bill. The customer cannot establish which extra charge they approved.
- **Recommended resolution** — Adjudicate a furnace installation with a substituted part and added labor. Identify authority and evidence for each invoiced difference.

## 10. Concurrent estimate decisions use competing clocks

- **Severity** — High
- **Description** — Approval depends on decision time and the current Sent version. A verbal acceptance before expiry can be entered after automatic expiry or after a replacement was issued. The first valid commitment rule does not specify whether the customer's decision or the office recording controls.
- **Affected documents** — 08 §4, 14 §§3,6, 19 §8, 27 §§4–8
- **Why it matters** — A customer and dispatcher can reasonably believe different prices are binding, with no permitted transition out of Expired or Superseded.
- **Recommended resolution** — Choose the controlling time and evidence standard for delayed decisions. Test the same decision recorded on either side of expiry and revision.

## 11. Migration can import a collectible balance without a collectible invoice

- **Severity** — High
- **Description** — Migration explicitly accepts an opening balance without transaction history. Collection requires an issued invoice and normal invoice creation requires completed work. No exception or eligibility boundary explains how an unpaid legacy invoice lacking its job is represented.
- **Affected documents** — 10 §§3–4, 11 §§4,7, 17 §§4,8, 24 §4
- **Why it matters** — A shop can reconcile opening totals at cutover yet be unable to take a customer's payment without inventing historical work.
- **Recommended resolution** — Agree the expected post-cutover treatment for a source invoice with a known outstanding balance and no recoverable job. Test both collection and reporting.

## 12. Cutover cannot prove the same source change was applied once

- **Severity** — High
- **Description** — The import identity identifies a source record. Changed content requires review. The freeze or final-delta instruction supplies no required watermark, ordering or proof that edits made during extraction were included in the approved totals.
- **Affected documents** — 14 §4, 17 §§4–8, 18 §4
- **Why it matters** — A paid legacy invoice can still open as collectible even when import counts reconcile. A later source correction may overwrite or conflict with live receipts.
- **Recommended resolution** — Require a cutover example with an invoice paid between extraction and publication and a verifiable boundary between legacy and live activity.

## 13. Property transfer can disclose a former customer's history

- **Severity** — High
- **Description** — Historical labels remain searchable, technicians can read relevant asset history and ownership changes preserve prior work. No rule classifies mixed evidence such as a boiler report containing the former owner's contact details in a photo or narrative.
- **Affected documents** — 07 §7, 13 decision rule 4, 14 §§5–6, 16 §§4,8–9, 29 §9
- **Why it matters** — A technician legitimately assigned by the new owner can receive the former owner's details through search snippets or an attachment even when structured contact fields are hidden.
- **Recommended resolution** — Specify the expected visibility of mixed-content service records after a sale. Verify the same outcome in timeline, full-text search and file retrieval.

## 14. First-Admin recovery has circular authority

- **Severity** — High
- **Description** — The last Admin cannot be removed. Recovery requires verified identity and recent verification, but control of a staff identity and authority to represent the business are separate facts. No adjudicator or evidence threshold is defined when the only Admin has left the company.
- **Affected documents** — 13 role responsibilities, 21 §§3–5, 22 §9
- **Why it matters** — A legitimate owner can lose operational control, or a requester with an old staff identity can acquire control of tenant records and payment settings.
- **Recommended resolution** — Determine who can resolve contested business ownership, the independent evidence required, and the audit outcome before enabling tenant recovery.

## 15. A lost offline draft has no authorized review path

- **Severity** — High
- **Description** — Stale uploads must be rejected and late notes routed through dispatch. Drafts are locked to the original identity on sign-out. No rule explains how dispatch receives verified observations if that identity is disabled before sync.
- **Affected documents** — 13 multi-tenant considerations, 19 §8, 25 §§5,8–9
- **Why it matters** — A boiler fault observed during signal loss can disappear from the replacement technician's history, or the device may expose the former employee's private cache to recover it.
- **Recommended resolution** — Decide whether the observation is recoverable and what dispatch can attest to. Exercise reassignment followed by account deactivation before reconnect.

## 16. Email retries assume provider capabilities that remain unselected

- **Severity** — High
- **Description** — The delivery contract promises one notice and requires checking uncertain provider outcomes. Provider selection is open and no acceptance condition requires durable deduplication or lookup after the provider accepts a message but its acknowledgment is lost.
- **Affected documents** — 15 §§4–5, 27 §4, 30 §§4–5, 35 §4
- **Why it matters** — Retrying may send two competing visit instructions. Suppressing the retry can leave a customer unaware that a crew is coming.
- **Recommended resolution** — Qualify the chosen provider against the lost-acknowledgment case and decide what uncertainty dispatch must see when one delivery cannot be proven.

## 17. API retry identity ends at the caller boundary

- **Severity** — High
- **Description** — A repeated request is recognized within the caller and intent scope. Two office users acting on the same completed job or the same real-world authorization produce different command identities. Duplicate billing is forbidden, but the unit of billable work is undefined.
- **Affected documents** — 18 §4, 19 §4, 10 §4, 28 §4
- **Why it matters** — Two drafts can bill overlapping labor, especially when replacement invoices and canceled partial work are involved. Valid API retries alone do not prevent it.
- **Recommended resolution** — Define how reviewers identify overlapping billable work across actors, corrections and replacement invoices. Test concurrent issuance by two dispatchers.

## 18. Pilot latency objectives lack a reproducible capacity boundary

- **Severity** — High
- **Description** — Relational search includes historical events, current authorization, snippets and counts. Imports and reporting share regional resources. A pilot peak is to be agreed, but the gate specifies no portfolio size, history depth, tenant skew or concurrent rebuild load.
- **Affected documents** — 14 §§6,9, 16 §§2,5, 18 §5, 22 §5, 24 §5, 32 §5, 35 §§4–5
- **Why it matters** — A clean p95 at a small shop says little about emergency bookings while another tenant reindexes years of service history. The stated isolation goal cannot yet fail a realistic load test.
- **Recommended resolution** — Define the launch load envelope and measure search and booking tails during a large import, report replay and index rebuild with realistic access filters.

## 19. State at a historical cutoff is ambiguous after a correction

- **Severity** — Medium
- **Description** — Operational periods use effective time and knowledge cutoffs use recording time. Linked corrections can restate results, but no precedence is defined for two corrections to the same observation or for a correction whose effective time predates its cause.
- **Affected documents** — 14 §§6,8–9, 24 §§4–5,8
- **Why it matters** — Reports can agree on present-day balances and still disagree on the historical open-job count or who owned a late visit at month end.
- **Recommended resolution** — Set expected as-known and restated answers for a twice-corrected event spanning month end. Compare independent timeline and report calculations.

## 20. Membership occurrence identity has no generating rule

- **Severity** — Medium
- **Description** — The documents count each occurrence once and preserve it across rescheduling. They do not define the occurrence for a semiannual agreement covering two units serviced on different days, or coverage renewed between visits.
- **Affected documents** — 05 Membership, 12 scenario 3, 13 permission matrix, 14 §2, 24 §4, 26 §4
- **Why it matters** — The same service can consume two entitlements or silently leave one unit overdue while reports show the agreement fulfilled.
- **Recommended resolution** — Determine the entitlement unit and completion boundary for one multi-unit agreement before using fulfillment as a release metric.

## 21. Archive eligibility depends on an undefined estimate outcome

- **Severity** — Medium
- **Description** — Archive requires estimates to be resolved or withdrawn. Approved is terminal even if no job was ever created. The specifications do not say whether unperformed approved work counts as resolved.
- **Affected documents** — 07 §4, 08 §§2–5, 12 scenario 5
- **Why it matters** — An account can disappear from routine intake with an outstanding approved installation, or remain unarchivable indefinitely after a customer abandons it.
- **Recommended resolution** — Decide the archive result for an accepted, unconverted quote and how an operator can substantiate that decision.

## 22. Recovery objectives conflict with the available recovery location

- **Severity** — Medium
- **Description** — Deployment assumes one approved region. Regional loss calls for recovery to an approved location, while regional approval and residency are still open. No recovery objective is explicitly scoped to zone failure versus total regional loss.
- **Affected documents** — 22 §2, 33 §§2,5,8, 35 §4
- **Why it matters** — A four-hour restoration test within the original region may pass while a region-wide outage leaves neither an approved destination nor accessible evidence files.
- **Recommended resolution** — State the failure domain covered by each recovery target and what evidence constitutes a valid regional exercise before citing that target at launch.
