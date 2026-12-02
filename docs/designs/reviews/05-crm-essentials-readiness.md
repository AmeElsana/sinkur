# Goldfish readiness — CRM essentials v1

**Design:** [crm-essentials-v1.md](../crm-essentials-v1.md)  
**Date:** 2025-12-02

## Comprehension

Seven office CRM surfaces: directories, record edit, notes, estimate steps, follow-on jobs, pagination. Builds on existing Fastify routes and Next office shell.

## Critic

- Notes are dispatcher-authored timeline facts, not customer-editable chat — aligns with permissions.
- Estimate send/approve are office-only; still no revision/supersession (deferred per MVP).
- Pagination is opaque cursor (id), not offset — sufficient for pilot lists.

## Readiness

| Item | Status |
|------|--------|
| Migration `linked_job_id` on estimates | Required |
| OpenAPI sync | Optional follow-up |
| Tests | scenario1 update + optional customer note test |

**Ready to implement:** yes.