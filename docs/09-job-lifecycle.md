# Job Lifecycle

## 1. Purpose

Coordinate authorized field work at one property, whether sold by estimate, requested by phone or covered by membership.

## 2. States

Unscheduled, Scheduled, En route, On site, On hold, Completed, Canceled

## 3. State Definitions

Unscheduled has authorized scope awaiting dispatch. Scheduled has an assigned technician and visit window. En route means travel started. On site means work or diagnosis started. On hold means further work is needed. Completed means performed authorized scope and findings are documented; remaining offered scope may be recorded as declined without staying open. Canceled closes the request when no authorized work was performed.

## 4. Allowed Transitions

Create as Unscheduled with customer, property, scope and authorization source. Unscheduled → Scheduled on assignment. Scheduled → Unscheduled if the slot is released. Scheduled → En route → On site as the technician travels and arrives. Scheduled → On site permits direct arrival. En route or On site → On hold with reason and next action. On hold → Scheduled for a new visit or → On site when work resumes at the property. On site → Completed after recording outcome, time and affected assets, including performed authorized scope when the customer declines further offered work on the same visit. Any open state → Canceled with reason when no authorized work was performed, or when dispatch voids the visit before performance begins.

## 5. Forbidden Transitions

Only listed transitions are allowed. Completed and Canceled are final. An invoice or failed payment cannot reopen field work.

## 6. User Permissions

- **Admin** — Dispatch, reassign, cancel and record field transitions on behalf of a technician with evidence.
- **Dispatcher** — Schedule, release, reassign and cancel work. Record verified field updates with their source.
- **Technician** — Update travel, arrival, holds and completion only on currently assigned work. Request reassignment, scope changes or cancellation through dispatch.

## 7. Edge Cases

Emergency calls may use recorded verbal authorization with caller, time and limits. Obtain further consent before exceeding scope. Unknown equipment can be identified on arrival. Reassign a Scheduled job in place. For an active visit, hold the job, preserve the outgoing technician’s notes, then schedule the replacement. A post-completion callback is a new linked job. When the customer declines additional or quoted scope after authorized work is performed, record performed authorized scope and declined scope on the job and customer timeline, complete the job, release the crew and issue an invoice for the performed authorized scope only. Later work on declined scope starts as a new linked job that retains context from the completed job. If the customer cancels before any authorized work is performed, cancel the job with reason and do not treat the visit as billable unless a separate call fee was within the recorded verbal authorization. Invoice line charges beyond the approved estimate require a documented scope-change authorization on the job before issue. Each job may have at most one active invoice Draft; a second issuer receives conflict.

## 8. Audit Trail Requirements

Preserve original source, authorization, property, equipment, assignment history, visit times, hold reason, findings and completion evidence. Record who acted, role or system source, effective time, recording time, prior and resulting state, and linked records. Append corrections while preserving original entries.

## 9. Timeline Events Generated

Job opened, scheduled, schedule released, technician reassigned, travel started, arrived, placed on hold, resumed, completed, canceled and follow-up linked. Show each event once on the customer timeline with the relevant property and work reference.

## 10. Acceptance Criteria

A burst-pipe call can reach Scheduled without an estimate. Reassigning it preserves its identity and removes the previous technician’s update rights. Completing it leaves concurrent jobs at the same customer untouched. After authorized isolation with a declined valve replacement, the job reaches Completed, the customer timeline retains performed and declined scope and a follow-up valve repair opens as a new linked job.
