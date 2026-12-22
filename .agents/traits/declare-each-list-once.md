---
name: declare-each-list-once
subject: Collections of definitions, such as HTTP API groups, Zero queries and
  mutators, routes, handler sets and registries.
requirement: Declare each area's collection once, where its contract lives, and
  build larger collections by merging the smaller ones. Don't keep a second
  list that must agree with the first, and don't write one flat list across
  areas.
purpose: Adding or removing an item is one edit, nothing can drift out of step,
  and the collection shows how the app is organized.
---

```diff
- export const mutators = defineMutatorsWithType<SyncSchema>()({ createTactic, updateTactic, …, createRole, … })
- const tacticMutatorNames = ["createTactic", "updateTactic", …] // again, for the Tactics page
+ export const tacticMutators = { create, update, delete }                          // sync/src/tactics/mutators.ts
+ export const mutators = defineMutatorsWithType<SyncSchema>()({ tactics: tacticMutators, roles: roleMutators, … }) // sync/src/mutators.ts
```
