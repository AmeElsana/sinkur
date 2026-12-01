# Sinkur specification index

Numbered specs are the **Elephant contract**. Implementation designs live under [designs/](designs/). EGM workflow: [EGM-WORKFLOW.md](EGM-WORKFLOW.md). Agent instructions: [AGENTS.md](../AGENTS.md). Closure evidence is tracked in [37-finding-closure-register.md](37-finding-closure-register.md) and [38-closure-test-plan.md](38-closure-test-plan.md).

## Contract tiers

### Tier A — Active contract (always cite for build and Goldfish)

| Docs | Role |
|------|------|
| [01-vision.md](01-vision.md) | Mission and problem |
| [02-product-design-manifesto.md](02-product-design-manifesto.md) | Product + UI values (merged manifesto) |
| [05-domain-model.md](05-domain-model.md) | Entities and boundaries |
| [07](07-customer-lifecycle.md)–[11](11-payment-lifecycle.md) | Lifecycles |
| [12-business-scenarios.md](12-business-scenarios.md) | End-to-end stories |
| [13-permissions-model.md](13-permissions-model.md) | Authorization |
| [14-timeline-event-system.md](14-timeline-event-system.md) | Events and history |
| [35-acceptance-criteria-master.md](35-acceptance-criteria-master.md) | Release bar |
| [37](37-finding-closure-register.md), [38](38-closure-test-plan.md) | Closure |

Architecture constraints for MVP: [18](18-database-architecture.md), [19](19-api-architecture.md), [21](21-authentication-architecture.md), [22](22-multi-tenant-architecture.md), plus [16](16-search-architecture.md), [26](26-dispatch-system.md), [28](28-payment-processing.md), [30](30-integration-framework.md).

### Tier B — Active contract with paired docs (do not delete either side)

| Pair | Use |
|------|-----|
| [08](08-estimate-lifecycle.md) + [27](27-estimate-engine.md) | Estimate states vs pricing rules |
| [11](11-payment-lifecycle.md) + [28](28-payment-processing.md) | Payment states vs processor integration |
| [13](13-permissions-model.md) + [23](23-audit-and-compliance.md) + [14](14-timeline-event-system.md) §8–9 | Access, audit, timeline publish |

Former **03**, **04**, **06** merged into [02-product-design-manifesto.md](02-product-design-manifesto.md) (numbers retired).

### Tier C — Archive (historical; not active Elephant input)

| Doc | Role |
|-----|------|
| [archive/36-architecture-gap-analysis.md](archive/36-architecture-gap-analysis.md) | Pre-fix independent review. **Authoritative resolutions:** [37](37-finding-closure-register.md) and lifecycles 07–35. |

### Tier D — Deferred for MVP v1 (remain valid; omit from first implementation design unless scoped)

Details: [deferred-mvp-v1.md](deferred-mvp-v1.md).

## Suggested read order (new contributors)

1. [01](01-vision.md) → [02](02-product-design-manifesto.md) → [05](05-domain-model.md)  
2. [07](07-customer-lifecycle.md)–[11](11-payment-lifecycle.md) + [12](12-business-scenarios.md)  
3. [13](13-permissions-model.md) + [14](14-timeline-event-system.md)  
4. Delivery docs 15–34 as needed by workstream  
5. [35](35-acceptance-criteria-master.md), [38](38-closure-test-plan.md)

## Document map (current numbers)

| Range | Topic |
|-------|--------|
| 01–02 | Vision and manifesto |
| 05 | Domain |
| 07–11 | Lifecycles |
| 12 | Scenarios |
| 13–14 | Permissions and timeline |
| 15–34 | Delivery architecture |
| 35 | Master acceptance |
| 37–38 | Closure register and test plan |
| — | Slots **03, 04, 06** retired (merged into 02) |