---
name: delete-visible-dependents-explicitly
subject: Zero mutators that delete a row other rows depend on.
requirement: The client's run deletes every dependent row that a query would
  still show once the parent is gone, children before parents, instead of
  relying on a Postgres cascade.
applicability: Does not apply to dependents that no query shows without their
  parent, such as link rows read only through it, or that the UI already drops
  when the parent is missing. The server's run may leave dependents to a
  Postgres cascade, but deletes explicitly those held by a foreign key that
  doesn't cascade.
purpose: Zero's client store has no foreign keys, so a cascade reaches it only
  after the server confirms the mutation. Until then, orphaned rows stay in
  lists and counts.
---

```ts
// Avoid: the Map's Grenade Lineups stay in the client's lists and counts
yield * operation("Maps.deleteRow", () => tx.mutate.map.delete({ id: map.id }));

// Prefer
yield * deleteMapContents(use, contents);
yield * operation("Maps.deleteRow", () => tx.mutate.map.delete({ id: map.id }));
```
