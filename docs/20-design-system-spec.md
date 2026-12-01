# Design System Specification

## 1. Purpose

Make the next operational action and its consequences clear at a desk or beside a boiler.

## 2. Scope

Assume a monochrome, responsive system with shared typography, spacing, focus, status and interaction conventions.

## 3. Responsibilities

Design maintains reusable patterns. Product names actions after domain transitions. Engineering verifies the same meaning across devices.

## 4. Functional Requirements

- Use white surfaces, black primary text, grayscale hierarchy and strong numerals for windows and amounts. Reserve semantic color for success, warning and danger, paired with words or symbols.
- Use search and compact tables for office queues, chronological facts for history and a single prominent next action for field work. Show property and asset identifiers before commitment. Preserve input and explain recovery on conflict or failure.

## 5. Non-Functional Requirements

Support keyboard-only operation, visible focus, descriptive controls, text enlargement and small screens. Target 44-pixel field touch areas. Use restrained motion respecting reduced-motion preferences.

## 6. User Roles Affected

Dispatcher prioritizes queues and schedules. Technician prioritizes current scope and next action. Admin uses the same patterns for review and corrections.

## 7. Domain Entities Affected

Jobs, assets, estimates, financial balances, memberships, customer and property context, timeline.

## 8. Edge Cases

A held job shows reason and next action. Pending payment and failed payment have distinct text. Unknown equipment can be identified at arrival.

## 9. Security Considerations

Render only authorized actions and fields. Server enforces each action. Hide sensitive site notes in previews and unrelated views.

## 10. Acceptance Criteria

1. A dispatcher identifies which of two properties needs a visit using keyboard alone.
2. A technician distinguishes pending collection from confirmed receipt without color.
3. At enlarged text size the primary field action and its feedback remain accessible without clipping.
