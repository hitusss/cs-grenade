---
name: choose-pipes-by-step-count
subject: TypeScript code that applies Effect-style functions to a value, with
  `pipe(value, …)` or `value.pipe(…)`.
requirement: Choose the form by the number of steps applied to the value. One
  step is a direct data-first call, such as `Option.match(tactic, {…})`
  rather than `pipe(tactic, Option.match({…}))` and `Stream.runHead(stream)`
  rather than `stream.pipe(Stream.runHead)`. Two or more steps are one pipe of
  data-last steps, starting from the value, such as
  `pipe(drawings, Array.filter(Drawing.guards.Text), Array.map(labelOf))`; never nest one
  step's call inside another's. Bind an intermediate value to a name instead
  only when that name tells the reader something.
applicability: One step on a subject that spans several lines, such as an
  `Effect.gen` body, a `Layer.mergeAll(...)` or a multi-line object, stays
  `subject.pipe(step)`, so the step's arguments sit next to its name instead of
  below the body. So does a step whose function has no data-first form, such as
  `Schema.NonEmptyString.pipe(Schema.brand("MapId"))`. What wraps an `Effect.fn` is passed as extra arguments after
  its body, not piped. A call that builds a value rather than
  transforming one, such as `Effect.gen(...)`, `Option.some(...)` or a
  constructor, is not a step. `sequence-effects-with-gen` decides when effects
  that run in order become a generator; this rule decides how the remaining
  calls are written.
purpose: One clear rule for every call site. A one-step pipe is ceremony
  around a single call. Nested calls read inside out, from the innermost value
  outward; a pipe starts from the value and reads in the order the steps run,
  keeps each step's arguments next to its name, and infers the types a nested
  call has to annotate.
---

```ts
// One step
// Avoid
pipe(drawing, Drawing.match({ Pen: …, Arrow: …, Text: … }))
client.verifyEmail(commandId, { token }).pipe(Effect.orDie)
// Prefer
Drawing.match(drawing, { Pen: …, Arrow: …, Text: … })
Effect.orDie(client.verifyEmail(commandId, { token }))

// One step on a multi-line subject stays a pipe
Effect.gen(function*() {
  // …
}).pipe(Effect.withSpan("Tactics.save"))

// Effect.fn takes its wrappers as arguments
Effect.fn("Tactics.save")(function*(tactic: Tactic) {
  // …
}, Effect.provide(layer))

// Two or more steps
// Avoid: read from the inside out
Array.map(Array.filter(drawings, Drawing.guards.Text), labelOf)
Array.map(Array.filter(tactics, (tactic) => tactic.side === "t"), toRow)
// Prefer
pipe(drawings, Array.filter(Drawing.guards.Text), Array.map(labelOf))
pipe(tactics, Array.filter((tactic) => tactic.side === "t"), Array.map(toRow))
// Also fine, when the intermediate value has a name worth reading
const tSideTactics = Array.filter(tactics, (tactic) => tactic.side === "t")
return Array.map(tSideTactics, toRow)

// Three or more steps
pipe(tactic.drawings, Array.filter(Drawing.guards.Text), Array.map(labelOf), Array.join(", "))
```
