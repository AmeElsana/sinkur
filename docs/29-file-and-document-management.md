# File and Document Management

## 1. Purpose

Preserve job evidence and the exact documents a customer received.

## 2. Scope

Assume private object storage for photos, PDFs and supported image files. Documents reference one tenant and an explicit record, purpose and sensitivity.

## 3. Responsibilities

Domain modules authorize attachment and retrieval. File workers validate and quarantine uploads. Issuance binds an immutable document version to its business terms.

## 4. Functional Requirements

- Stage upload privately, check declared and detected type, enforce size limits, scan, then publish the verified attachment and timeline fact. Preserve uploader, capture time, source record, digest and version.
- Retain issued quote and invoice versions. Corrections create linked successors. Distinguish an uploaded service photo from evidence supporting an approval decision.

## 5. Non-Functional Requirements

Resume interrupted uploads without duplicate attachment events. Bound processing time and storage per tenant. Recover original bytes and verify digests during restore.

## 6. User Roles Affected

Office attaches evidence within its entity grants. Assigned technicians submit job or equipment evidence. Only authorized audit reviewers access restricted evidence.

## 7. Domain Entities Affected

Equipment, Property, Job, Estimate, Invoice, Payment receipt reference, Membership agreement, Customer and TimelineEvent.

## 8. Edge Cases

Unscanned files stay unavailable. Assignment may change during upload. Recheck rights before publishing. An orphaned staging upload can expire under a documented staging policy. After property ownership transfer, flag attachments that may contain prior-owner personal data for review before broad technician retrieval.

## 9. Security Considerations

Authorize each download against current scope through a controlled retrieval path. Keep storage private, remove incidental location metadata from service photos where feasible and prevent executable content from rendering.

## 10. Acceptance Criteria

1. A former technician cannot retrieve an attachment through a saved link.
2. Retrying a furnace photo upload publishes one verified attachment.
3. A revised estimate retains the exact prior issued document.
