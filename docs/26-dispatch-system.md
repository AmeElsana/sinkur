# Dispatch System

## 1. Purpose

Allocate crews and visit windows while keeping urgent calls and planned maintenance moving.

## 2. Scope

Assume manual dispatch, one property per job, named crew members and tenant-local scheduling. Automated route optimization is outside the launch scope.

## 3. Responsibilities

Dispatcher owns schedule and customer coordination. Technician reports actual travel and arrival. Admin resolves exceptions under the same job lifecycle.

## 4. Functional Requirements

- Capture customer, verified property, source, authorization limits and urgency before opening work. Queue unscheduled jobs by emergency priority then required time and intake time. Check availability and recorded skill requirements.
- Reserve each assigned technician and the visit window; release or retain reservations per person on partial diversion. Reject overlapping active bookings for a technician. For emergency displacement, first agree a revised plan for the displaced job. Release its window and record who needs notification. When one of two assignees is diverted, release only that reservation while the job remains on hold with a named owning technician for resume.
- Reassign Scheduled work in place. Hold active work with notes before scheduling a replacement. Rescheduling preserves membership occurrence and job identity.

## 5. Non-Functional Requirements

Target office acknowledgment of a committed booking within two seconds at pilot peak. Concurrent edits must return current assignment and avoid partial crew bookings.

## 6. User Roles Affected

Admin and Dispatcher schedule or cancel. Technician requests changes and records supported field transitions.

## 7. Domain Entities Affected

Job, Technician, Customer, Property, Equipment, Membership, Estimate and TimelineEvent.

## 8. Edge Cases

Daylight-saving ambiguity requires an explicit offset. Store actual travel separately from booked windows. An emergency leak may proceed on documented verbal authorization. When a technician is still On site past the next confirmed window start, treat the on-site job as binding, mark the next booking at risk and assign dispatcher follow-up with the affected customer.

## 9. Security Considerations

Keep site access details scoped to assigned crew. Revoke outgoing access at reassignment. Dispatch cannot approve extra customer scope on its own.

## 10. Acceptance Criteria

1. Two dispatchers booking the same specialist for overlapping visits produce one committed reservation.
2. A burst pipe can be dispatched without an estimate.
3. A replacement sees the outgoing technician's observations and the original job identity.
4. A technician still On site when the next window starts marks that booking at risk and records dispatcher follow-up.
