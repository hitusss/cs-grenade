import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type {
  MutateRequest,
  MutatorResult,
  MutatorResultDetails,
  ReadonlyJSONValue,
} from "@rocicorp/zero";

import { Effect, Schema } from "effect";

import { operationField } from "@cs-grenade/observability/dependency";
import { requestFields } from "@cs-grenade/observability/policy";

import { recordBrowserEvent } from "@/features/observability/browser";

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

export type SyncRequest<A> = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => A;
export type SubmitMutation = SyncRequest<Mutation>;
export type MutationWorkflow = (submit: SubmitMutation) => Mutation;

const message = "Could not save changes. Try again.";

const recordMutationFailure = (failure: MutationError) =>
  Effect.sync(() => recordBrowserEvent({ type: "mutation", error: failure._tag }));

export const mutationDefect = (cause: unknown) => {
  const failure = new MutationSubmissionError({ message, cause });
  return Effect.logError("Mutation defect").pipe(
    Effect.andThen(recordMutationFailure(failure)),
    Effect.andThen(Effect.fail(failure)),
  );
};

const reportMutationFailure = (failure: MutationError) =>
  Effect.logWarning("Mutation failed").pipe(
    Effect.andThen(recordMutationFailure(failure)),
    Effect.annotateLogs({
      [requestFields.errorType]: failure._tag,
      ...(failure._tag === "MutationTransportError" ? { phase: failure.phase } : {}),
    }),
  );

export const runMutation = (workflow: MutationWorkflow, send: SyncRequest<MutatorResult>) =>
  Effect.suspend(() =>
    workflow((request) =>
      submitMutation(() => send(request)).pipe(
        Effect.tapError(reportMutationFailure),
        Effect.annotateLogs({ [operationField]: request.mutator.mutatorName }),
      ),
    ),
  ).pipe(Effect.catchDefect(mutationDefect));

const checkResult = Effect.fn("Sync.checkResult")(function* (
  phase: "client" | "server",
  result: Promise<MutatorResultDetails>,
) {
  const details = yield* Effect.tryPromise({
    try: () => result,
    catch: (cause) => new MutationTransportError({ phase, message, cause }),
  });
  if (details.type === "error") {
    const fields = {
      message: details.error.type === "app" ? details.error.message : message,
      cause: details.error,
    };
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
