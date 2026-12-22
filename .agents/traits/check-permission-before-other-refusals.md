---
name: check-permission-before-other-refusals
subject: The order of steps in a Zero mutator or a server-side operation it
  delegates to.
requirement: On the server, a mutator checks the caller's permission before any
  other refusal, and settles existing state and validation before the writes
  they guard. A refusal the caller could receive without permission says nothing
  about stored rows.
applicability: When the permission depends on the stored row, such as its
  creator or its rank, reading that row and handling its absence come first, and
  the permission check follows immediately. A helper that saves child rows may
  validate them after the parent is written, because a refusal rolls back the
  whole transaction. A single SQL statement that checks and writes together
  satisfies the order. The client's run skips permission checks, because only
  the server's context carries the caller's access.
purpose: A refusal such as a taken name or a duplicate ID reveals what is
  stored, so a Member without permission must be refused before reaching it.
  Checks placed before their writes also keep each rule next to the state it
  reads.
---

```ts
// Avoid: tells a Member who can't create Maps which names are taken
yield* rejectTakenName(tx, { name: args.name, mapId: args.id });
if (ctx.location === "server" && !can(ctx.access, "map.create")) {
  return yield* Effect.fail(Rejection.cases.CannotCreateMap.make({ mapId: args.id }));
}

// Prefer: permission, existing state, validation, writes
if (ctx.location === "server" && !can(ctx.access, "map.create")) {
  return yield* Effect.fail(Rejection.cases.CannotCreateMap.make({ mapId: args.id }));
}

yield* rejectExistingId(tx, { lookup, onConflict });
yield* rejectTakenName(tx, { name: args.name, mapId: args.id });

yield* operation("Maps.insert", () => tx.mutate.map.insert({ … }));
```
