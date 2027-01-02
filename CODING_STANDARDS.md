# Coding standards

These rules apply to every line of TypeScript you write or change, tests included. Where nearby code or a library's guide differs, follow this document, and leave code outside your change as it is. Generated files, `packages/db/migrations/` and shadcn's files (`components/ui/` and `hooks/use-mobile.ts` in `apps/web/src`) are exempt.

`vp check` and `vp run unused` enforce further rules and explain them when they fail. They aren't repeated here.

## Modules

- **Owner**: put code in the narrowest feature whose requirements would make it change. Code that only _uses_ another feature stays in its own feature, and a feature's code stays home even when others import it.
- **One job per module**, named for that job: `save-map.ts`, `radar-order.ts`. Parsing, formatting, settings and reusable rules each get their own module, and a module that wires others together holds only the wiring. Helpers that do one job together share its module, as in `media/attach.ts`.
- **Shared domain rules stand alone**: a validation schema, authorization decision or display label that several modules need lives in a module that imports no component, mutator or database adapter, so the UI and the server can share it. One that a single module uses stays private to it.
- **One declaration**: a list, or a stored ID, limit or path that modules must agree on, is declared once, and other lists derive from it. A feature declares its own mutators, queries, rejections or endpoints, and the package root merges them. Tests may repeat a literal to pin it.
- **Dependency direction**: features don't import each other in a circle, except through a `*-page.tsx` that combines them.
- **Public paths**: a package offers each symbol at one path, either its entry point or one subpath. Extract shared code when a second real use exists.
- **Imports**: in the apps, `./` within a folder and `@/` everywhere else; in a package, relative paths. An app file that another package imports, such as `telemetry-names.ts`, uses only relative paths, because `@/` doesn't resolve there. Import tables by domain: `@cs-grenade/db/schema/access`.

## Names and types

- Name a decision, transformation, composed schema, layer or policy when the name explains the caller better than the mechanics do.
- Name by these patterns:
  - `<result>Of` derives one thing from another: `columnsOf(tactic)`, `rankOf(roles)`.
  - `format<Subject>` turns a value into display text: `formatBytes(bytes)`.
  - `<subject>Message` words an error: `selectionErrorMessage(error)`.
  - `<subject>Labels` maps each value to its display label: `sideLabels[side]`.
  - `find<Thing>` returns an `Option`. `load<Thing>` reads what should be there. `reject<Problem>` fails when it finds the problem.
  - `<thing>Id` is an identifier. Write `ID` only where an external API does: `userID={userId}`.
  - `next<Field>` is a computed replacement value: `nextUpdatedAt`.
  - `<name>Millis` is a number of milliseconds: `idleTimeoutMillis`.
- Name an option for the caller's purpose (`drawings`, `onSaved`), not its mechanics (`shows`). Pair counterparts (`reads`/`changes`), and use one name per concept: Effect's, when it has one.
- After the main subject, pass related parameters as one object: `updateMap(id, { changes, expectedVersion })`. Always group parameters that a caller could swap unnoticed, such as two IDs: `giveRole({ userId, roleId })`. A callback or comparator keeps the shape its API calls it with.
- Annotate with a named type or let TypeScript infer. Give a schema's type the schema's name, on the line after it: `export type TacticDraft = typeof TacticDraft.Type`. Add a missing name beside the schema or variant instead of computing the type where it is used. Compute only what has no owner to name it: a library's result (`ReturnType<typeof authClient.useSession>`), what an Effect infers (`Effect.Error<ReturnType<typeof uploadMedia>>`) or a generic schema (`ReturnType<typeof apiResult<A, E>>["Type"]`). `Tag["Service"]` and `(typeof list)[number]` count as named.

## Values and state

- **Absence** is `Option<A>`, and `Schema.Option(A)` in schemas. Wire formats, database rows and other external shapes keep `null`, so convert where the value enters our logic: decode a nullable column with `Schema.OptionFromNullOr`, and pass `Option.fromNullishOr(map.createdById)` to a domain rule. Optional props and option fields use `?`. A yes/no presence check needs no `Option`.
- **Exclusive phases** are one tagged union with each phase's data on its variant, in place of several booleans and optional fields. Independent facts stay separate. Wire formats and database rows keep their shape; model the phases where they are decoded.
- **Time and randomness** are read inside the Effect that needs them. Synchronous code with no Effect context may use `SecureRandom`'s `*Unsafe` functions.
- **Variants** are declared once with `Schema.TaggedUnion`, and always built and tested through the union:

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

For a pure function's result that is never stored, sent or kept in state, use `Data.taggedEnum` instead: `RangeRequest.Last({ suffix })`, `RangeRequest.$is("Last")`, `RangeRequest.$match(…)`. When an external shape fixes another discriminant, keep it with `Schema.toTaggedUnion("kind")`.

## Control flow

- Dispatch on a closed union with its own `match`, an exhaustive `Match`, or a handler record typed with `satisfies`, so that a new variant is a type error. For an open set or a partial match, name the fallback.
- Return early for guards: failed preconditions, stale input, nothing to do. Write two ordinary alternatives as `if`/`else`.
- Put a blank line between phases: setup, a read with the guard that consumes it, each independent check, writes. Keep one operation's statements together.

## Collections and Effects

- Keep a `for` loop for imperative work, such as effects with an early exit.
- Test emptiness with `Array.isReadonlyArrayEmpty` and `Array.isReadonlyArrayNonEmpty` (`Array.isArrayEmpty` and `Array.isArrayNonEmpty` for mutable arrays), not with `length`. Use `Array.match` when both cases produce a value.
- Use the combinator that already exists: `Option.getOrNull`, `Array.getSomes`, `Effect.fromResult`, `Record.map`.
- Pass a function itself, `Array.map(radars, viewedRadarOf)`, when a lambda would only forward its argument. Keep the lambda when the combinator's index would land in an optional second parameter, when a method needs its receiver, or when the function's wider parameter would widen the inferred type.
- Give each step one job: filter, transform or collect. Filter with a union's guard so that the type narrows, and keep `flatMap` for items that expand into several. Keep predicates pure, and compute the sets and counts they need first.
- Call one step directly: `Array.map(radars, viewedRadarOf)`. Write two or more as one pipe that starts from the value: `pipe(tactic.drawings, Array.filter(…), Array.map(…))`. A lookup or conversion may nest inside one step: `Option.map(Array.head(calls), kindOf)`. Use `.pipe` for one step on a multi-line subject or around a whole Effect, and for a step with no data-first form: `ClientChosenId.pipe(Schema.brand("MapId"))`.
- When a later effect reads an earlier result, write `Effect.gen` or `Effect.fn` (or `Option.gen`, `Result.gen`) instead of nesting `flatMap`. A single `flatMap` into one last call can stay.
- Keep what wraps the whole effect (`provide`, `catchTags`, `retry`, `withSpan`) outside the generator: in `.pipe`, or as extra arguments after an `Effect.fn` body.

## Errors

- **Tags follow handling.** Give two failures separate tags when callers handle them differently. When only the wording or telemetry differs, declare one error whose `reason` is a `Schema.TaggedUnion`, as `MutationRejected` does.
- A service that wraps a database, storage or API has one infrastructure error, such as `MediaStoreError`. It covers a failed call and an answer that doesn't decode, because callers can only report either one.
- **Carry data, never wording**: what the caller can act on, and safe identifiers. Include the `cause` when the error replaces another failure, unless it is an expected refusal of someone's input. Include the `operation` only when one error covers several. Make a field optional only when some code raises the error without it.
- Declare an error with a branded `Schema.TaggedError` when it crosses the wire, carries a `cause`, belongs to another schema, or is registered for telemetry by its `identifier`. Declare every other error with `Data.TaggedError`. A closed set of refusals may instead be one `Schema.TaggedUnion`, as `Rejection` is.

```ts
export class MediaStoreError extends Schema.TaggedError<
  MediaStoreError,
  { readonly brand: unique symbol }
>()("MediaStoreError", { operation: Schema.String, cause: Schema.Defect() }) {}
```

- Declare an error in the module that raises it or beside the service interface that promises it. Give errors their own file only when several modules raise them and none owns the failure, as in `packages/sync/src/errors.ts`. An error that an HTTP endpoint returns lives with that endpoint in `packages/contracts`, and the server raises it directly where it detects the failure.
- Translate failures by name with `Effect.catchTag` or `Effect.catchTags`, and leave unknown tags in the error channel so that a new failure is a type error. Add `Effect.satisfiesErrorType<never>()` where every failure must be handled.
- Handle a whole channel with `Effect.mapError`, `Effect.match` or `Effect.catch` only when it means one thing, or when the handler takes a named union such as `MutationError`, so that a new tag is a type error.
- Drop a failure only when the work is optional, such as preloading, and name the tags you drop.
- Classify exceptions from non-Effect code once, in the `catch` of `Effect.try` or `Effect.tryPromise`. Pass a failure that already has the right tag through unwrapped.

### Wording

Word an error where it is shown:

- In an app, keep the message in the module that shows it. Give it its own file only when several modules share the wording for a set of tags.
- For errors defined in a shared package, keep the wording in that package's `*-messages.ts`, keyed by tag.
- A schema check may carry its own message when every form that uses it needs the same one.
- An error that only a runner prints (Vitest, Alchemy, `NodeRuntime.runMain`) words itself in its `message` getter.

A message starts with literal, searchable text, says **what failed and why** as specifically as the tag allows, and ends with **one way forward**. Blame nobody, and use the reader's words: Members see glossary terms, operators see the operation to inspect. If the outcome is uncertain, send the reader to check it before retrying. Write an error code as one complete literal, so that searching for it finds its source.

> The Tactic links to the same Grenade Lineup more than once. Remove the duplicate link and try again.

## Comments

Code ships without comments: names, types and structure carry the meaning. Only a surprise forced by something we can't change earns one: an upstream bug, an external API's quirk or a platform limit. Text that a tool or license requires also stays.

- **Prove the claim** against the version we use, by reading its source or docs or by reproducing it. Then name the cause and link the proof: a path in the installed package, as `packages/sync/src/errors.ts` does, or a URL to the exact section or release tag, as `packages/observability/src/exporters.ts` does. Delete a claim you can't prove.
- **A surprise in our own code** is a sign to reshape it. Rename, extract, delete the dead path or use the real API until nothing needs explaining.
- **A constraint of our own**, such as an order that matters or two values that must agree, belongs in a type, runtime check, test or lint rule (`vite.config.ts` or `tools/oxlint-plugin`). Before removing a warning, trace what it protects. If you can't encode that constraint within the task, keep the warning and report it.
- **A suppression** (`oxlint-disable` or `@ts-expect-error`) needs the same proof as a comment. Without it, fix what the suppression hides.
- **A workaround** lasts only as long as its cause. Once an upgrade removes the cause, delete the code and its comment together.

Before finishing, check every comment and suppression in your diff against this section.

## Web

### Components

- Route files only wire: params, search validated by an Effect schema, breadcrumb and a component from `src/features/`.
- Type props inline. Name the type `<Component>Props` when it is reused or long.
- Move save workflows, draft rules and other logic out of components into plain modules that tests can call without rendering.
- Load a heavy component with `lazyRouteComponent`, declared in the component file that callers import, as `map-view.tsx` does. Preload it from `PreloadComponents`, or from the loader of the lazy component that renders it.
- Read the clock and random values in event handlers or `useEffect` and keep the result in state, so that rendering stays pure.
- Stop a component's effects when it goes away, and set state only while they are live:
  - Work that an event starts uses `run` or the `lifetime` signal from `useLifetime`.
  - Work that a `useEffect` starts uses an `AbortController` that its cleanup aborts.
  - Work the Member can cancel or replace gets its own controller, as in `use-media-conversion.ts`.
- Call the HTTP API through `ApiClient` in `@/lib/api`. Only Better Auth's client, media URLs and the telemetry recorder go around it.

### Pages

- Gate a page with `can(access, …)` and `RestrictedPage`, or `SettingsPage`'s `allowed` in Settings.
- When a page's main query has no rows, render `EmptyResult`, which separates loading, failed and truly empty. When its rows are on screen and only a refresh failed, keep them and show nothing.
- When another query fails and that hides information or blocks an action, show `QueryFailure` beside the content, so that the Member can try again.
- Build other states from `LoadingState` and `ContentState`, and put errors in an element with `role="alert"`.
- Check a query with `isConfirmed` when cached data is good enough, and with `isComplete` before saying that something is missing or deleted.

### Mutations

- Write one action per mutation in the feature's `<thing>-actions.ts`, and nothing else there: `createMap(draft)`, `updateMap(id, { changes, expectedVersion })`, `deleteMap(id)`. An action returns a `MutationWorkflow`, which generates the IDs and random values that the mutator needs and may return a result, such as the new ID.
- A child that Members edit inside a draft, such as a Radar or a new Landing Spot, gets its ID when it enters the draft.
- Run a workflow through `useMutate`, and word failures with `mutationErrorMessage`.
  - `mutateConfirmed` waits for the server. Use it when the next step depends on the answer: closing a form, leaving the page, showing an Invite link.
  - `optimistic` doesn't wait. Use it when the Member stays on the page, and show the returned `status`.
- Confirm a destructive action with `ConfirmButton` or `ConfirmationContent` from `@/components/confirmation`. Use `usePendingDelete` when the page shows the thing being deleted.

### Forms

- Build forms with TanStack Form's `useForm`, validated by an Effect schema through `Schema.toStandardSchemaV1`.
- When the content has a `version`, submit the `expectedVersion` from when editing started, and word a conflict with `versionConflictOf`.
- Name what a form holds `<Thing>Fields`, in `<thing>-form.ts` with `empty<Thing>Fields` and `<thing>FieldsOf`. Turn it into the contract's `<Thing>Draft` with `<thing>DraftOf` in the same file, or in `save-<thing>.ts` when saving uploads Media first.
- Save content through `useSaveForm`, which reports crashes and stops when the form goes away. Word its failures with one function, such as `mutationErrorMessage` or `mediaSaveErrorMessage`.
- Decide once whether a form can submit, and use that decision for both the submit handler and the button.
- Show field errors with `FieldError` and a failed save with `SubmitFailure`. Guard unsaved work with `useDiscardChanges`.

Two forms differ on purpose:

- **Create Invite** has no schema or discard guard. It checks the chosen Roles against the live ones, and keeps the submission and its one-time link in one union, `InviteCreation`.
- **The Role editor** stays open over a live Role. It holds only the edits (`RoleEdits`), validates each changed field, saves them with `optimistic` and clears the ones the server confirmed.

## Data and sync

### Schema changes

1. Change `packages/db/src/schema/`. Export a new table from its `index.ts` and add its relations to `packages/db/src/relations.ts`.
2. If Members' clients need a new table or column, list it in `packages/sync/drizzle-zero.config.ts`. Everything listed there syncs to browsers, so keep secrets out. `invite.secret_hash` is unlisted and written by SQL for this reason.
3. Run `vp run db:generate`. It writes the Drizzle migration, then regenerates the Zero schema and adds a publication migration if the synced tables or columns changed.
4. If existing rows need changing, run `vpx drizzle-kit generate --custom --name=<name>` in `packages/db` and write the SQL in the migration it creates. Write no other file in `packages/db/migrations/` by hand.

A deploy migrates the database before it replaces the Workers, and open tabs run the old bundle until they reload. Give a new required column a default, and drop or rename a column only after a release that no longer uses it.

### Permissions

- An authorization rule lives with the feature it protects (`members/member-removal.ts`). `access` holds what Access is and the rules that several features share.
- Members may update and delete the Maps, Grenade Lineups and Tactics they added while they hold the matching create Permission: use `canChangeContent`. Invites, Roles and Members follow Permissions strictly.
- A new Permission that makes no sense without another one also goes in `implied` in `access/access.ts`.
- Check permissions in a mutator only when `ctx.location === "server"`. In queries, use `readable` with `nothing`. Members can read their own Access and Profile without a Permission.
- When a feature's mutators start to depend on the order of Roles, set the feature in `access/depends-on-ranks.ts`, so that the Server locks the order while they run.

### Mutators

- Define mutators with `defineWorkflow`, wrap writes in `operation(name, …)`, and read through `query(name, { schema, run })` so that rows are decoded.
- Name an operation after the feature whose module runs it: `Maps.deleteTactic` when deleting a Map deletes its Tactics. Name query argument schemas `ById` and `By<Parent>`, or for another relationship, such as `LinkingTo`.
- Name the contract for what a Member writes `<Thing>Draft`, without an `id`. Only a child that is edited inside it, such as a Radar, carries one. Name a mutator's argument schema by its verb: `Create<Thing>`, which adds the `id` to the draft, `Update<Thing>`, `RevokeInvite`.
- Keep `mutators.ts` to mutators with their schemas, row lookups and column conversions. A traced helper, such as `Effect.fn("Tactics.saveLinks")`, lives in the module for its job, even when only one mutator uses it.
- Order a mutator as: permission, existing state, validation, writes.
  - When the permission depends on the stored row, such as its creator, read the row and handle its absence first, then check permission immediately.
  - A refusal reachable without permission reveals nothing about the stored data beyond the ID the caller sent.
  - A helper that saves child rows may validate them after the parent's write, because a refusal rolls back the transaction.
  - One SQL statement may check and write together.
- Refuse with a `Rejection` case. Declare its fields in the feature's `rejections.ts` and its wording in `rejection-messages.ts`.
- Mutators run again on every rebase and on the server, so IDs and other random values arrive as args. A mutator may read `Clock`, because the server's run replaces the client's.
- Call `rejectExistingId` before inserting a client-supplied ID: Zero's server insert silently keeps an existing row. For rows saved again with their parent, such as a Map's Radars, look only under other parents. Upserts, link rows keyed by the pair they connect, and rows keyed by a Media ID that `attachMedia` claimed need no check.
- Content that several Members can edit has a `version`. Its update takes `expectedVersion`, calls `rejectStaleVersion` and stores the next version.

### Locks, uploads and cascades

- When a check on another row must still hold at the write, lock that row first with `lockRow`. Lock several rows, or take a weaker lock, in one statement ordered by ID, as `keep-radars-while-saving.ts` does. Different tables need no agreed lock order: the Server runs a mutator again when it loses a race to another transaction, as `is-lost-race.ts` defines it.
- Attach and release uploads only through `attachMedia`, `replaceMedia` and `detachMedia`. Deleting a Map is the exception: one statement in `delete-map.ts` deletes its content and releases all of their uploads.
- In the client's run, delete the dependent rows a query would still show without their parent, children first: Postgres cascades don't reach the client store. Rows the UI already drops when their parent is missing can stay. In the server's run, leave dependents to the cascade and delete only those held by a foreign key that doesn't cascade, such as `throw_radar_id`.

## Server and telemetry

### HTTP endpoints

Our own endpoints go through `ServerApi`. Better Auth and Zero keep the routes that their protocols define.

1. Declare the endpoint, its schemas and its errors in `packages/contracts/src/<feature>.ts`, and add a new group to `ServerApi` in `api.ts`.
2. Handle it with `HttpApiBuilder.group` in `features/<feature>/handlers.ts`, and wire a new group into `src/http/router.ts`.
3. Wrap an endpoint that works without sign-in in `limitRequests`, and list `TooManyRequests` in its contract. Health is exempt.
4. Turn infrastructure errors into a 503 by name, `Effect.catchTag(["ConfigError", "AdmissionPersistenceError"], unavailable)`, and list `ServiceUnavailable` in the contract. It carries the trace ID, so show that in the error message.

`features/invites` is a small complete example.

### Services

Build a service that wraps a database, storage or API in a function that takes that boundary, as `mediaStoreFromBucket` and `memberAccessFromDatabase` do. Tests then pass a fake bucket or PGlite.

Provide services that use the database inside each request, over one shared `Database.layer`, as `MediaServices` does. The request then owns one connection pool and closes it after the response.

Build a runtime's `ConfigProvider` from only the keys it declares, as `requestConfig` does, and decode secrets as `Redacted`.

### Telemetry

Before adding a log message or metric, name the question it helps an operator answer. Reuse existing telemetry when it already answers that question.

Workers filter what they export by name, and nothing warns you about an unlisted one: a metric or field is dropped, an error is reported as "internal", a log message becomes "Application event", and a span that doesn't match `Feature.operation` becomes "internal". A listed field exports its value unchanged, so list only fields whose values can never be private.

- Add the literal of a new metric, field or log message to the feature's `telemetry-names.ts`, make sure the runtime's `workerTelemetry` policy receives it (the Server's comes from `apps/server/src/telemetry-names.ts`), and refer to it by that constant: `Metric.counter(metrics.cleanupRuns)`. Server features keep their span names there too, because `observeOperation` measures some of them by the same name.
- Give a metric only attributes with a small, fixed set of values, such as a route template, operation name or outcome, never an ID or a URL. Each new value adds a time series and a line on every chart grouped by it.
- Chart a new metric in `infra/src/dashboard.ts`. Every Worker invocation exports its own copy of each time series, because each has its own `service.instance.id`, so measure what happens on every request with a span instead.
- Record a failure where it's known. If the Member sees one that the Server may never receive, such as an upload that lost its connection, report it from the browser as an event whose reason comes from a fixed list.
- Export the reason with the error. When one tag covers several causes, such as `UnsupportedMediaType` with its `reason`, register that field too. Traces may be sampled (`AXIOM_TRACE_RATIO`), so a failure that matters also needs a log message or metric. Record failures before you sample successes.
- Compare durations, not start times, of spans from different Workers. Their clocks can differ by more than a second.
- Time only what the metric's name promises: a reconnect starts when the browser tries again, not when a hidden tab disconnects. Leave work that is expected to be slow, such as a cold start or a large upload, out of slow-request warnings by listing its route in `expectedSlow`.
- Give work that several requests share, or that outlives its request, the parent span of the request that started it, as `traceContinuation` does. A separate runtime starts a new trace otherwise.
- Measure a database statement once, where it runs. `operation`, `query`, `admissionQuery` and `observeOperation` each measure, so a function that calls one of them only gets a span.
- Add a new infrastructure error to its module's `…Errors` category map, such as `mediaStoreErrors`, and include the map in the `workerTelemetry` policy of every runtime that reports the error. If the error reaches `unavailable`, also add the message operators see to `failureMessages`, keyed by tag. Other errors are logged with their category's message.
- When a Worker logs a failure or records one it recovered from, annotate it with `failureAttributesOf(error)`, or with `errorCodeAttributesOf(error)` for an exception without a tag. For an unexpected exception, `crashAttributesOf(error)` adds its name and where in our code it happened. The `cause` and its message are never exported.
- Keep log messages constant and put values in `Effect.annotateLogs` under a registered field. When a message tells operators where to look, check that the place holds the data.
- When you change telemetry, test what is exported, as `packages/observability/tests/observability.test.ts` does: expected fields are there and private values aren't. Then read the charts in `infra/src/dashboard.ts` that use it. Its tests check that every metric has a chart, not what the chart measures, so confirm that each query still matches its title.

## Tests

### Where tests go

Tests live in each package's `tests/` folder as `*.test.ts`. In `apps/web` the folder and suffix choose the runner:

- Plain modules: `tests/unit/*.test.ts` or `.tsx`
- Rendered components and browser APIs: `tests/browser/*.browser.ts` or `.tsx`
- Playwright specs for the whole app: `tests/e2e/*.e2e.ts`

Name a test file after the module, feature or workflow it covers. Add `-concurrency` when it runs transactions at the same time. Look for an existing helper beside the suites before writing one, and move a helper into its own file there once a second suite needs it.

### How to write them

- Name a test for the behavior someone relies on, in glossary terms: "a refused Invite never displays a shareable link".
- Choose the runner by what the test calls:
  - **Code that returns an Effect**: `it.effect` from `@effect/vitest`, with `assert` for values, `assertSome`, `assertNone` and `deepStrictEqual` from `@effect/vitest/utils` for Options and errors, `Effect.flip` to reach a failure, and `TestClock` to move time. Those utilities need Node, so browser tests compare with `assert.deepEqual`.
  - **Plain functions, rendered components and Playwright specs**: their runner's `test` and `expect`. Use `assert` there only to narrow a type.
  - **Alchemy stacks in `infra`**: the `test` that `Test.make` returns, with `assert`.
- Fake the outermost boundary and run our own services for real. When Effect provides the boundary service, fake that one: supply `FetchHttpClient.Fetch` beneath the real `ApiClient`, script its responses, then assert on what was sent. Otherwise fake our service that wraps the database or storage, such as `MediaStore` or `MemberAccess`. A fake returns or fails as scripted and leaves the far side's rules to the far side's tests.
- Run mutators, queries and database code against PGlite from `@cs-grenade/db/testing`, which needs `globalSetup: ["@cs-grenade/db/pglite-template"]` in the package's `vite.config.ts`. Give code that takes our `Database` a `databaseOnPGlite(client)`. Use its `postgresForSuite`, which starts Postgres in Docker, when the test needs concurrent transactions, row locks or a real connection.
- In browser tests, find controls by role and accessible name, form inputs by role or label, and copy by its text. Use `querySelector` only for what none of these reach, such as SVG geometry.
