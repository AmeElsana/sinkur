# Mobile Technician Workflows

## 1. Purpose

Let a technician identify the right site, perform authorized work and report the outcome from the field.

## 2. Scope

Assume online reads of protected job details. Offline support is limited to encrypted local capture of observations for work already opened under an active assignment.

## 3. Responsibilities

Dispatch owns assignment, scope changes and scheduling. Technician records field facts. Server accepts changes only under current authority.

## 4. Functional Requirements

- Present assigned visits with property, time window, authorized scope, relevant asset history and site contact. Follow the transitions in [09](09-job-lifecycle.md), including direct arrival. Record unit identity, findings, time, materials and outcome before completion.
- Hold with reason and next action when parts or additional consent are needed. A return on open work retains the job. A callback after completion needs a linked new assignment. Collection after completion requires an explicit collection assignment with a defined remainder after partial pay. On reassignment, transfer unsynced drafts to the incoming technician before deactivating the outgoing account when possible.

## 5. Non-Functional Requirements

Distinguish saved on device, submitted and confirmed. Retain original observation time. Support retry without duplicate notes or completion. Minimize foreground typing and use large labeled actions.

## 6. User Roles Affected

Technician acts on current assignments. Dispatcher reviews conflicts and reassigns. Admin can record verified field actions with source attribution.

## 7. Domain Entities Affected

Technician, Job, Property, Equipment, Customer, Estimate scope, Membership coverage, Invoice and Payment.

## 8. Edge Cases

If reassigned while offline, reject queued field updates on reconnect unless pending local drafts were transferred to the replacement assignee before the outgoing identity lost access. Route remaining late observations through verified dispatch review preserving observer and time. Require connectivity for payment or committed state transitions.

## 9. Security Considerations

Separate local drafts by tenant and identity. Lock them on sign-out or switching. Exclude access codes and payment credentials from offline capture. Recheck permissions before sending attachments.

## 10. Acceptance Criteria

1. A plumber records a valve observation during signal loss and syncs it once.
2. A stale completion cannot close a reassigned job.
3. A technician can collect an issued balance after completion only during an active collection grant.
