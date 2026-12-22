---
name: separate-domain-rules-from-implementation
subject: Domain rules, validation schemas, authorization decisions, and reusable operations embedded in implementation modules.
requirement: Keep independently consumed domain rules and representations accessible without importing unrelated UI components, mutation implementations, persistence adapters, or infrastructure integrations. When a domain rule is needed across implementation boundaries, extract it into an appropriately named module within its owning domain.
purpose: Prevent consumers from depending on incidental implementation details and allow domain behavior to be reused, tested, and changed independently.
---

Examples include role validation schemas used by both forms
and mutations, authorization decisions used by UI and server
operations, and display labels shared across several views.

Keep private implementation details colocated with their
consumer when there is no independent responsibility.

Preserve transaction boundaries, query efficiency, and
existing behavior when separating responsibilities.
