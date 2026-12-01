# Notification System

## 1. Purpose

Deliver the next actionable update to the person responsible for the work.

## 2. Scope

Assume in-app staff notices and transactional customer email at launch. SMS and promotional campaigns require separate decisions.

## 3. Responsibilities

Domain workflows establish commitments. Delivery workers resolve the recipient, send and track delivery. Dispatch owns failed customer contact.

## 4. Functional Requirements

- Assignment or schedule changes notify the current crew. Send the verified site contact the visit window and the billing contact the issued invoice. Estimate delivery identifies the issued version.
- Consume committed events once per recipient, purpose and channel. Record material delivery outcomes against the originating work. Keep queued, accepted by provider, delivered, uncertain and failed distinct. Approve email providers only when they support idempotency keys and delivery status lookup. Retry only after lookup shows non-delivery when the prior acceptance acknowledgment was lost. Show uncertain delivery to dispatch before a second customer send.

## 5. Non-Functional Requirements

Retry transient failures with backoff. Before retry, check provider outcome and whether the commitment is still current. Surface unresolved delivery to dispatch with a manual contact action.

## 6. User Roles Affected

Admin and Dispatcher review tenant delivery exceptions. Technician reads assigned notices. Customers receive only the addressed communication.

## 7. Domain Entities Affected

Customer, Property, Estimate, Job, Invoice, Payment and TimelineEvent.

## 8. Edge Cases

Reassignment suppresses unsent notices to the former technician. A bounced email leaves the invoice issued and prompts contact verification.

## 9. Security Considerations

Recheck recipient, tenant and scope immediately before dispatch. Keep entry instructions and financial details out of device previews.

## 10. Acceptance Criteria

1. Replaying a scheduled event sends one current window per intended recipient.
2. A bounced furnace quote retains its issued terms and creates an actionable delivery exception.
3. A superseded quote queued for delivery is suppressed.
