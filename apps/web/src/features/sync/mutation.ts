import type { MutatorResult, MutatorResultDetails } from "@rocicorp/zero";

import { Effect, Schema } from "effect";

const failure = { message: Schema.String, cause: Schema.Defect() };

export class MutationSubmissionError extends Schema.TaggedError<
  MutationSubmissionError,
  { readonly brand: unique symbol }
>()("MutationSubmissionError", failure) {}
export class MutationClientError extends Schema.TaggedError<
  MutationClientError,
  { readonly brand: unique symbol }
>()("MutationClientError", failure) {}
export class MutationServerError extends Schema.TaggedError<
  MutationServerError,
  { readonly brand: unique symbol }
>()("MutationServerError", failure) {}
export class MutationTransportError extends Schema.TaggedError<
  MutationTransportError,
  { readonly brand: unique symbol }
>()("MutationTransportError", { ...failure, phase: Schema.Literals(["client", "server"]) }) {}

export type MutationError =
  | MutationSubmissionError
  | MutationClientError
  | MutationServerError
  | MutationTransportError;
export type Mutation = Effect.Effect<void, MutationError>;

const message = "Could not save changes. Try again.";

const checkResult = Effect.fn("Sync.checkResult")(function* (
  phase: "client" | "server",
  result: Promise<MutatorResultDetails>,
) {
  const details = yield* Effect.tryPromise({
    try: () => result,
    catch: (cause) => new MutationTransportError({ phase, message, cause }),
  });
  if (details.type === "error") {
    const fields = { message: details.error.message, cause: details.error };
    return yield* phase === "client"
      ? new MutationClientError(fields)
      : new MutationServerError(fields);
  }
});

export const submitMutation = Effect.fn("Sync.mutate")(function* (submit: () => MutatorResult) {
  const result = yield* Effect.try({
    try: submit,
    catch: (cause) => new MutationSubmissionError({ message, cause }),
  });
  yield* Effect.all([checkResult("client", result.client), checkResult("server", result.server)], {
    concurrency: "unbounded",
  });
});
