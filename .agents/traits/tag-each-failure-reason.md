---
name: tag-each-failure-reason
subject: Typed errors that application-owned Effect code fails with.
requirement: Give each distinct reason for failure its own tagged error
  (`Schema.TaggedError`, `Data.TaggedError` or a tagged union variant). Brand
  a `Schema.TaggedError`, so errors with the same fields stay distinct types,
  and use it for any error that carries a `cause`. Carry
  the structured data callers need to act on the failure and the safe domain
  identifiers already known at the failure site. Include the operation when
  it adds diagnostic context and the underlying cause when useful and safe
  to retain. The error carries data, not wording; write the message a person
  reads where the error is shown, not on the error definition. Wording for an
  error or reason defined in a shared package lives in that package, in a
  module keyed by the error or reason that only display code calls, so every
  app shows the same text without copying it; an app words only the errors
  it defines itself. The failure site never renders wording.
applicability: A union type alias may name a module's related errors. Wrapping
  an external library's error is fine when callers handle it as one reason.
  Defects for bugs need no tag. When the wording shown is fixed from outside,
  such as a protocol's error text or text a compatibility requirement freezes,
  still tag the reason, and render the fixed text where the error is shown.
  An error that only a runner the project doesn't own displays, such as an
  uncaught failure printed by Vitest, Alchemy or `NodeRuntime.runMain`, has no
  display site in application code, so its `message` getter is where it is
  shown.
purpose: Callers and tests can match failures exhaustively by tag, and logs
  and traces can explain failures without parsing prose.
---

Wording for shared errors lives in their package and is called only where the error is shown:

```ts
// packages/contracts/src/media-messages.ts
export const uploadErrorMessage = (error: SignInRequired | UploadNotAllowed | …): string =>
  Match.valueTags(error, { SignInRequired: () => "Your session ended. …", … });

// packages/sync/src/maps/rejection-messages.ts
export const mapRejectionMessages = {
  MissingMap: () => "That Map no longer exists. Refresh the list and choose an existing Map.",
  …
} satisfies Partial<RejectionMessages>;

// apps/web: display code imports the wording
const uploadRefused = (error: SignInRequired | UploadNotAllowed | …) =>
  Effect.succeed(uploadErrorMessage(error));
MutationServerError: ({ reason }) =>
  Option.match(reason, { onNone: () => "The server rejected the changes. …", onSome: rejectionMessage }),
```

The web's own errors, such as `MutationClientError` or a failed browser image conversion, keep their
wording in the web.

Shown by a runner, so the getter is the display site:

```ts
class NoPublicationTables extends Schema.TaggedError<
  NoPublicationTables,
  { readonly brand: unique symbol }
>()("NoPublicationTables", {}) {
  override get message() {
    return "The Zero schema has no tables to publish. Select tables in drizzle-zero.config.ts and regenerate the schema.";
  }
}

NodeRuntime.runMain(Effect.provide(program, NodeServices.layer));
```
