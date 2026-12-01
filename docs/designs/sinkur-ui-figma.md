# Sinkur UI — Figma source

## Reference kit

- **Community:** [Apple iOS UI Kit](https://www.figma.com/community/file/1527721578857867021)
- **Sinkur fork (optional):** _Paste your duplicated file URL here when ready._

Duplicating is **not** required to start implementation; the community file plus this doc define adaptation rules.

## Adaptation policy

Bind [02-product-design-manifesto.md](../02-product-design-manifesto.md) and [20-design-system-spec.md](../20-design-system-spec.md).

| From iOS kit | Sinkur rule |
|--------------|-------------|
| System blue primary | **Black** text on **white** surfaces; grayscale hierarchy |
| Grouped card stacks on home | **Dispatch queue = data table** (doc 20) |
| Vibrancy / blur materials | **Forbidden** |
| List rows, form cells | Use for **detail** panels and forms |
| 44pt touch targets | Required on field-oriented web views |

**Strategy:** Adapt HIG **metrics and components** on web; do not ship literal iOS chrome on desktop.

## Reference frames (define in Figma)

| Frame | Pattern |
|-------|---------|
| Dispatch queue | Sortable table, keyboard search, property column |
| Job / customer detail | Grouped list + chronological timeline column |
| Field next action | Large primary CTA, scope summary (mobile-first layout for phase 2) |

## Component map (fill as built)

| Figma / pattern | Code location |
|-----------------|---------------|
| Table / list header | `apps/web/components/data-table/` |
| Grouped section | `apps/web/components/ui/section.tsx` |
| Primary button | `apps/web/components/ui/button.tsx` |
| Form field | `apps/web/components/ui/field.tsx` |
| Status badge | `apps/web/components/ui/status.tsx` (text + optional semantic color) |

## Typography

- Prefer **SF Pro** on Apple platforms; web stack: **Inter** or **system-ui** with HIG-like scale (11/13/15/17/20/24/28).
- Strong numerals for amounts and time windows.

## PR rule

UI PRs cite frame name or file URL when implementation follows a specific Figma revision.