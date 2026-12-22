---
name: organize-by-domain-ownership
subject: Placement of modules, components, hooks, types, schemas, and operations.
requirement: Place code in the domain or capability that owns its primary responsibility. Determine ownership from the behavior it implements, the concepts it represents, and the requirements that would cause it to change. Using another feature's functionality does not establish ownership. Keep domain-specific code within its feature, including when other features consume it.
purpose: Keep code predictable to locate, preserve meaningful feature boundaries, and prevent incidental dependencies from determining project structure.
---

Prefer the narrowest meaningful owner.

A workflow may coordinate multiple features when the workflow
itself has a clear owner.

Place domain-independent mechanisms in an appropriate shared
location when their responsibility justifies it.

Avoid creating shared abstractions for hypothetical reuse.
