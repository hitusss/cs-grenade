# Coding standards

How TypeScript is written in this repository. Every rule applies to every line you write or change, tests included. Where nearby code differs, follow this document and leave code outside your change as it is.

Generated files and `packages/db/migrations/` are exempt.

## Modules

- **Owner**: put code in the narrowest feature whose requirements would make it change. Code that only _uses_ another feature stays with its own feature, and a feature's code stays home even when others import it.
- **One job per module**: name the file for that job (`save-tactic.ts`, `radar-order.ts`, `can-change-content.ts`). Parsing, formatting, settings and reusable rules each get their own module; a module that wires others together holds only the wiring.
- **Shared domain rules stand alone**: a validation schema, authorization decision or display label that more than one module needs lives in a module that imports no component, mutator or database adapter, so the UI and the server can share it. One that a single module uses stays private to that module.
- **Authorization rules** live with the feature they protect (`members/member-removal.ts`). `access` holds what Access is and the rules that several features share.
- **Mutator files** hold argument schemas and `defineWorkflow` calls. A traced helper, `Effect.fn(syncOperation(…))`, gets its own module even when only one mutator uses it.
- **Declare each list once**: a feature declares its own mutators, queries, rejections or endpoints, and the package root merges them (`{ tactics: tacticMutators, roles: roleMutators }`). Derive any other list from that one.
- **Declare each shared value once**: a stored ID, a limit or a path that two modules must agree on has one declaration, such as `instanceId`. Tests may repeat the literal to pin it.
- **Dependency direction**: features don't import each other in a circle, except through a `*-page.tsx` that combines them. No feature imports `shell`.
- **Package entry points** export only what another package or app imports. Import database tables by domain: `@cs-grenade/db/schema/access`.
- **Imports**: `./` within a feature and `@/` across features in the apps; relative paths within a package. Relative imports end in `.ts`, except in `apps/web`, which omits extensions. Import contracts by subpath: `@cs-grenade/contracts/maps`.
- Extract shared code when a second real use exists.

## Names and types

- Name a decision or transformation when the name explains the caller better than the mechanics do. Keep short, obvious expressions inline.
- Name a function that derives one thing from another `<result>Of`: `columnsOf(tactic)`, `rankOf(roles)`. A function that turns a value into display text is `format<Subject>`: `formatBytes(bytes)`. One that words an error is `<subject>Message`: `selectionErrorMessage(error)`.
- Name an identifier `<thing>Id`: `userId`, `ownerId`. Write `ID` only where an external API spells it that way, such as Zero's `userID` option: `userID={userId}`.
- Name a computed replacement value `next<Field>`: `nextUpdatedAt`, `nextName`.
- Name options for the caller's purpose (`drawings`, `onSaved`), not its mechanics (`shows`), pair counterparts (`reads`/`changes`), reuse Effect's word for the same concept (`pollInterval`, `maxAttempts`), and keep one name per concept.
- Name what a form holds `<Thing>Fields`, in `<thing>-form.ts` with `empty<Thing>Fields` and `<thing>FieldsOf`. Name the contract for what a mutator receives `<Thing>Draft`: `TacticFields` in the form becomes a `TacticDraft`.
- After the main subject, pass related parameters as one object with `readonly` fields: `checkMap(tx, tactic)`, but `saveLinks(tx, { tactic, previous })`. Always do this when two parameters share a type. One or two obvious parameters may stay positional, and a callback keeps the shape its API calls it with.
- When code names a schema's type, give the type the schema's name and declare it on the next line: `export const TacticDraft = Schema.Struct({…})`, then `export type TacticDraft = typeof TacticDraft.Type`.
- Name a composed schema, layer or policy where it is declared (`TacticName`) and refer to it by name. A one-off composition whose meaning is obvious may stay inline.
- Annotate with the named type or let TypeScript infer. If a schema or one of its variants has no named type, add one beside it instead of computing the type at the use site. A service's shape as `Tag["Service"]` and a constant list's element as `(typeof list)[number]` already count as named. Compute a type, as in `ReturnType<typeof authClient.useSession>`, when its owner exports no name and inference can't supply it.
- Use `interface` for object shapes and `type` for unions and schema types.
- Keep Effect module names unaliased and qualify the native global of the same name, even in a file that doesn't import the module: `Array.map(…)`, `globalThis.Array.isArray(…)`, `globalThis.Record<string, string>`. Qualify the native `Set` and `Map` too: `new globalThis.Set(…)`.

## Values and state

- **Absence** is `Option<A>`, and `Schema.Option(A)` in schemas. Wire formats, database rows and other external shapes keep their `null`; convert with `Option.fromNullishOr` where the value enters application code. Optional props and option fields use `?`. A plain yes/no presence check needs no `Option`, and a component returns `null` to render nothing.
- **Exclusive phases** are one tagged union with each phase's data on its variant, in place of several booleans and optional fields. Independent facts stay separate, and a truly binary flag stays a boolean. Wire formats and database rows keep their shape; model the phases where they are decoded.
- **Time and randomness** come from Effect: `Clock`, `DateTime`, `Random` and `SecureRandom`, read inside the Effect that needs them. Synchronous code with no Effect context may use `SecureRandom`'s `*Unsafe` functions. Components read them in event handlers or `useEffect` and keep the result in state, so rendering stays pure.
- **Variants** are declared once, with `Schema.TaggedUnion` (or `Data.taggedEnum` for in-process values that never become workflow state, such as the result of a pure function), and always built and tested through the union:

```ts
const SaveStatus = Schema.TaggedUnion({
  Idle: {},
  Saving: {},
  Failed: { message: Schema.String },
});
type SaveStatus = typeof SaveStatus.Type;

SaveStatus.cases.Failed.make({ message }); // build
SaveStatus.guards.Failed(status); // test one case
SaveStatus.match(status, { Idle: …, Saving: …, Failed: … }); // handle every case
```

A `Data.taggedEnum` spells these `RangeRequest.Last({ suffix })`, `RangeRequest.$is("Last")` and `RangeRequest.$match(…)`. When an external shape fixes another discriminant, keep it with `Schema.toTaggedUnion("kind")`.

## Control flow

- Dispatch on a closed union with its own `match`, `Match.valueTags` or another exhaustive `Match`, or a handler record typed with `satisfies`, so a new variant is a type error. These replace `switch`. For an open set or a partial match, name the fallback.
- Use a ternary for one short two-way choice. For more outcomes, use a match or `if`/`else`.
- Return early for guards: failed preconditions, stale input, nothing to do. Write two ordinary alternatives as `if`/`else`.
- Put a blank line between phases: setup, a read with the guard that consumes it, each independent check, writes, the return. Keep one operation's statements together, and a trivial function unpadded.
- In a generator, put a blank line between the last `yield*` and the `return`, even in a two-line body.
- Put a blank line between top-level definitions. A schema with its type, or a group of related constants, counts as one definition.

## Collections and pipes

- Use Effect's `Array`, `Record` and `Option` functions to derive, search and fold. Keep a `for` loop for inherently imperative work, such as effects with an early exit.
- Test emptiness with `Array.isReadonlyArrayEmpty` or `Array.isReadonlyArrayNonEmpty`, or their mutable forms `Array.isArrayEmpty` and `Array.isArrayNonEmpty`. Use `Array.match` when both cases produce a value.
- Prefer the combinator that already exists: `Option.getOrNull`, `Option.toArray`, `Array.getSomes`, `Effect.fromResult`, `Record.map`.
- Pass a function itself, `Array.map(radars, viewedRadarOf)`, when a lambda would only forward its argument. Keep the lambda when:
  - the combinator's index would land in the function's optional second parameter;
  - the function is a method that needs its receiver: `(id) => known.has(id)`;
  - the function's wider parameter would widen the inferred type.
- Give each step one job: filter, transform or collect. Drop items with `Array.filter`, and keep `flatMap` for items that expand into several. `Array.filterMap` suits a step whose decoding decides what to keep. Filter with a union's guard so the type narrows.
- Keep predicates pure. Compute sets and counts before testing them.
- Choose the form by the number of steps. The call that builds the starting value isn't a step. Name an intermediate value when the name tells the reader something.

```ts
// One step: call it directly
Array.map(radars, viewedRadarOf);

// Two or more: one pipe, starting from the value
pipe(tactic.drawings, Array.filter(Drawing.guards.Text), Array.map(labelOf));

// One step on a multi-line subject: .pipe, so the step sits after the body
Effect.gen(function* () {
  // …
}).pipe(Effect.provide(layer));

// One step with no data-first form: .pipe
ClientChosenId.pipe(Schema.brand("MapId"));
```

## Effects

- When a later effect reads an earlier result, write `Effect.gen` or `Effect.fn` and bind each result with `yield*`. The same goes for `Option.gen` and `Result.gen`. A single `flatMap` into one last call can stay as it is.
- When an object, array, argument list or ternary uses a yielded result, bind the `yield*` to a name first. An effect run only for what it does is a bare `yield*` statement.
- Keep what wraps the whole effect (`provide`, `catchTags`, `retry`, `withSpan`) outside the generator. With `Effect.fn`, pass it as extra arguments after the body.

## Errors

- **One tag per reason.** Two failures that need different handling or wording are two errors.
  - A service that wraps a database, storage or API has one infrastructure error, such as `MediaStoreError`. It covers a failed call and an answer that doesn't decode, because callers can only report either one.
  - When callers handle several reasons alike but the wording or telemetry differs, declare one error whose `reason` is a `Schema.TaggedUnion`, as `MutationRejected` and `ZeroCacheError` do.
- **Carry data, never wording.** Include what the caller can act on and safe identifiers. Include the `cause` when the error replaces another failure, unless it is an expected refusal of someone's input. Include the `operation` only when one error covers several. Make a field optional only when some code raises the error without it.
- Declare an error with `Schema.TaggedError` when it crosses the wire, carries a `cause`, belongs to another schema, or is registered for telemetry by its `identifier`. Brand it so that errors with the same fields stay distinct types. Declare every other error with `Data.TaggedError`. A closed set of refusals may instead be the variants of one `Schema.TaggedUnion`, as `Rejection` is.

```ts
export class MediaStoreError extends Schema.TaggedError<
  MediaStoreError,
  { readonly brand: unique symbol }
>()("MediaStoreError", { operation: Schema.String, cause: Schema.Defect() }) {}
```

- Declare an error in the module that raises it or beside the service interface that promises it, and export it only when another module imports it. Give errors their own file only when several modules raise them and none of those modules owns the failure, as `packages/sync/src/errors.ts` does. An error that an HTTP endpoint returns lives with that endpoint in `packages/contracts`.
- Raise a contract error directly where the server detects the failure. Don't raise an internal error that is only ever renamed to a contract error.
- Translate failures by name with `Effect.catchTag` or `Effect.catchTags`, and leave unknown tags in the error channel so that a new failure is a type error. Add `Effect.satisfiesErrorType<never>()` where every failure must be handled.
- Handle a whole channel with `Effect.mapError`, `Effect.match` or `Effect.catch` only when it means one thing, or when the handler takes a named union such as `MutationError`, so that a tag outside the union is a type error.
- Outside tests, drop a failure only when the work is optional, such as preloading, and name the tags you drop. `Effect.ignore`, `Effect.option` and `Effect.orElseSucceed` also hide failures added later.
- Classify exceptions from non-Effect code once, in the `catch` of `Effect.try` or `Effect.tryPromise`. Pass a failure that already has the right tag through unwrapped.

### Wording

Write the message where the error is shown. In an app, keep it in the module that shows it, and give it its own file only when several modules share the wording for a set of error tags. Wording for errors defined in a shared package lives in that package's `*-messages.ts`, keyed by tag. A schema check may carry its own message when every form that uses it needs the same one. An error that only a runner prints (Vitest, Alchemy, `NodeRuntime.runMain`) words itself in its `message` getter.

A message starts with literal, searchable text, says **what failed and why** as specifically as the tag allows, and ends with **one way forward**. Keep it calm, blame nobody, and use the reader's words: Members see glossary terms, operators see the operation to inspect. If the outcome is uncertain, send the reader to check it before retrying. Write an error code as one complete literal, so searching for it finds its source.

In all copy, use straight apostrophes and contract "not": "can't", "isn't", "don't". Keep "could not", which is how a failure message starts.

> The Tactic links to the same Grenade Lineup more than once. Remove the duplicate link and try again.

> The server could not confirm your changes. Check whether your changes were saved.

## Comments

Write a comment only for a surprise forced by something we can't change: an upstream bug, an external API's quirk or a platform limit. Name the cause and link the evidence:

```ts
// Axiom rounds metric times to the second, so exports that share a series overwrite each other.
// https://axiom.co/docs/query-data/metrics
```

Text that a tool or license requires, such as `/// <reference …>`, also stays.

A surprise in our own code is a sign to reshape it: rename, extract, or delete the dead path. Express our own constraints, such as an order that matters or two values that must agree, as a type, runtime check, test or lint rule. Before removing a warning, trace what it protects. If you can't encode that constraint yet, keep the warning and report it.

## Telemetry

Workers export only names that can't carry private data. Metrics, fields, errors and log messages are allowlisted: an unlisted metric or field is dropped, an unlisted error is reported as "internal", and an unlisted log message becomes "Application event". A span keeps its name only when it matches `Feature.operation` in letters alone, and is otherwise reported as "internal".

- Name a span with a fixed `Feature.operation` literal, such as `Effect.fn("Maps.saveRadars")`. Never build the name from data: anything that fits the pattern is exported. Server features keep theirs in `telemetry-names.ts`, because `observeOperation` measures some of them by the same name.
- Add the literal of a new metric, field or log message to the feature's `telemetry-names.ts`, make sure the app root `telemetry-names.ts` merges it, and refer to it from there: `Metric.counter(metrics.deleted)`.
- Add a new infrastructure error to its module's `…Errors` category map (such as `mediaStoreErrors`), and include the map in the `workerTelemetry` policy of the runtime that reports the error. If the error reaches `unavailable`, also add the message operators see to `failureMessages` in the feature's `telemetry-names.ts`, keyed by tag. Other errors are logged with their category's message.
- When a Worker logs a failure or records one it recovered from, annotate it with `failureAttributesOf(error)`, which adds the tag and the database or system code. Use `errorCodeAttributesOf(error)` for an exception without a tag. The `cause` itself is never exported.
- Keep log messages constant and put values in `Effect.annotateLogs` under a registered field.

## Sync

- Define mutators with `defineWorkflow`, wrap writes in `operation(name, …)`, and read through `query(name, { schema, run })` so that rows are decoded.
- Order a mutator as: permission, existing state, validation, writes.
  - When the permission depends on the stored row, such as its creator, read the row and handle its absence first, then check permission immediately.
  - A refusal reachable without permission reveals nothing about the stored data beyond the ID the caller sent.
  - A helper that saves child rows may validate them after the parent's write, because a refusal rolls back the transaction.
  - One SQL statement may check and write together.
- Check permissions in a mutator only when `ctx.location === "server"`. In queries, use `readable` with `nothing`.
- Name an operation after the feature whose module runs it: `Maps.deleteTactic` when deleting a Map deletes its Tactics. Name query argument schemas `ById` and `By<Parent>`.
- Refuse with a `Rejection` case. Declare its fields in the feature's `rejections.ts` and its wording in `rejection-messages.ts`.
- Mutators run again on every rebase and on the server, so the web workflow that submits one generates its IDs and other random values and passes them as args. A mutator may read `Clock`, because the server's run replaces the client's.
- Call `rejectExistingId` before inserting a client-supplied ID: Zero's server insert silently keeps an existing row. For rows saved again with their parent, such as a Map's Radars, look only under other parents. Upserts, link rows keyed by the pair they connect, and rows keyed by a Media ID that `attachMedia` claimed need no check.
- In the client's run, delete the dependent rows a query would still show without their parent, children first; Postgres cascades don't reach the client store. Rows the UI already drops when their parent is missing can stay. In the server's run, leave dependents to the cascade and delete only those held by a foreign key that doesn't cascade, such as `throw_radar_id`.

## React

- Route files only wire: params, breadcrumb and a component from `src/features/`.
- Write components and hooks as `function` declarations, with props typed inline. Name the props type when it is reused or long.
- Load a component lazily with `lazyRouteComponent`, declared in the component file that callers import (`map-view.tsx`, `map-marker.tsx`), and export its preload function from the same file. Don't add a separate `lazy-*` file.
- Move save workflows, draft rules and other logic out of components into plain modules that tests can call without rendering.
- Call `mutators` only in plain modules such as `role-actions.ts`. A workflow takes its subject first and `submit` last, as an option, or from the caller as a `MutationWorkflow`.
- Submit mutations through `useMutate`, and word failures with `mutationErrorMessage` or `mutationFailureHandlers`.
- Confirm a destructive action with `ConfirmButton` or `ConfirmationContent` from `@/components/confirmation`.
- Decide once whether a form can submit, and use that decision for both the submit handler and the button.
- Check a query with `isConfirmed` when cached data is good enough, and with `isComplete` before saying that something is missing or deleted.
- Tie effects started by a component to its lifetime with an `AbortController` signal, and set state only while it is live.
- Gate pages with `can(access, …)` and `RestrictedPage`. Show loading and empty states with `LoadingState` and `ContentState`, and errors in an element with `role="alert"`.

## Tests

- Name a test file after the module, feature or workflow it covers. Add `-concurrency` when it runs transactions at the same time.
- Move a helper into its own file beside the suites once a second suite needs it, as `test-root.ts` is.
- Name a test for the behavior someone relies on, in glossary terms: "a refused Invite never displays a shareable link".
- Test code that returns an Effect with `it.effect` from `@effect/vitest`: `assert` for values, `deepStrictEqual` from `@effect/vitest/utils` for errors, `Effect.flip` to reach a failure, `TestClock` to move time. Yield the Effect in the test body and let the test run it; use `it.live` when it needs the real clock and `it.layer` to share a layer. Plain functions, rendered components and Playwright specs use their runner's `test` and `expect`.
- Fake the outermost boundary and run our own services for real. When Effect provides the boundary service, fake that one: supply `FetchHttpClient.Fetch` beneath the real `ApiClient`, script its responses, then assert on what was sent. Otherwise fake our service that wraps the database or storage, such as `MediaStore` or `MemberAccess`. A fake returns or fails as scripted and leaves the far side's rules to the far side's tests.
- Run mutators, queries and database code against PGlite from `@cs-grenade/db/testing`. Use its `postgresForSuite`, which starts Postgres in Docker, when the test needs concurrent transactions, row locks or a real connection.
- In browser tests, find controls by role and accessible name, form inputs by role or label, and copy by its text. Use `querySelector` only for what none of these reach, such as SVG geometry.
