---
name: reject-existing-ids-before-inserting
subject: Zero mutators that insert a row whose ID comes from the mutator's args.
requirement: Before the insert, the mutator calls `rejectExistingId` with a
  lookup for that ID and a Rejection that names the conflict. A row the caller
  may already own, such as a Radar being saved again on its own Map, is looked
  up only where it would belong to someone else.
applicability: Does not apply to upserts, to link rows whose key is the pair
  they connect, where inserting an existing pair changes nothing, or to rows
  keyed by a Media ID that `attachMedia` has already claimed.
purpose: Zero's server-side insert is `ON CONFLICT DO NOTHING`, so inserting an
  ID that exists reports success, keeps the other row and lets the rest of the
  mutation attach its children to it.
---

```ts
// Avoid: with a reused ID, the Radars below join someone else's Map
yield* operation("Maps.insert", () => tx.mutate.map.insert({ id: args.id, … }));
yield* saveRadars(use, { mapId: args.id, radarsUppermostFirst: args.radars });

// Prefer
yield* rejectExistingId(tx, {
  lookup: zql.map.where("id", args.id).one(),
  onConflict: Rejection.cases.DuplicateMap.make({ mapId: args.id }),
});
yield* operation("Maps.insert", () => tx.mutate.map.insert({ id: args.id, … }));
```
