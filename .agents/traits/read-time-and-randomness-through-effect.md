---
name: read-time-and-randomness-through-effect
subject: Application-owned TypeScript that reads the current time or produces
  random values, tokens or IDs.
requirement: Read the time through `Clock` (such as `Clock.currentTimeMillis`
  or `DateTime.now`) and random values through Effect's `Random` or
  `SecureRandom` service, inside the Effect that needs them. Do not call
  `Date.now()`, `new Date()`, `Math.random()`, `crypto.randomUUID()` or
  `crypto.randomBytes()` directly. A Zero mutator never produces random values
  or IDs; the mutation workflow that calls it generates them and passes them
  in the mutator's args. A React component never reads the time or produces a
  random value while rendering; it does so in an event handler or a
  `useEffect` and keeps the result in state.
applicability: Code with no Effect context, such as a Schema default, a
  synchronous constructor or a synchronous helper called from an event
  handler, may use `SecureRandom`'s `*Unsafe` functions. A mutator may read
  `Clock`, such as for `updatedAt`, because the server's run replaces the
  client's.
purpose: >-
  Zero runs each mutator on the client, again on every rebase, and on the
  server, so a value generated inside it would differ between runs and the
  optimistic row would be replaced by one with another ID. Rendering stays
  pure, so server and client renders match and a re-render shows the same
  values. Tests control time and randomness with `TestClock` or a seeded
  service instead of waiting or guessing.
---

```ts
// Mutation workflow: generate the ID, then pass it in
export const createRole = (select: (id: RoleId) => void): MutationWorkflow =>
  Effect.fn("Roles.create")(function* (submit: SubmitMutation) {
    const random = yield* SecureRandom.SecureRandom;
    const uuid = yield* random.uuidV4();

    const id = RoleId.make(uuid);
    const mutation = submit(mutators.roles.create({ id, name: "new role" }));
    select(id);
    yield* mutation;
  }, Effect.provide(SecureRandom.layerWebCrypto));

// Mutator: reads Clock, never generates the ID
const now = yield* Clock.currentTimeMillis;
yield* operation("Roles.insert", () => tx.mutate.role.insert({ id: args.id, createdAt: now, … }));
```

Provide `SecureRandom.layerWebCrypto` (from `effect/crypto`) where the service is used; it works in
browsers, Workers and Node.
