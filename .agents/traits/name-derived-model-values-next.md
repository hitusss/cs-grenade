---
name: name-derived-model-values-next
subject: Local bindings for replacement field values in Zero mutators and React
  state updates.
requirement: When a mutator or state update binds a computed replacement before
  writing it, name it next<Field>, such as nextUpdatedAt or nextName. A value
  already ready to write, such as a mutator arg, needs no intermediate alias.
purpose: Readers can distinguish the stored or current field from its
  replacement, especially when the same replacement is written to several rows
  or sent in a mutation.
---

```ts
const nextUpdatedAt = yield * Clock.currentTimeMillis;
yield *
  operation("Members.upsertRole", () =>
    tx.mutate.memberRole.upsert({ ...args, updatedAt: nextUpdatedAt }),
  );
```
