import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type {
  MutateRequest,
  MutatorResult,
  MutatorResultDetails,
  ReadonlyJSONValue,
} from "@rocicorp/zero";

import { Effect, Match, Option, Schema } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";
import { operationField } from "@cs-grenade/observability/dependency";
import { requestFields } from "@cs-grenade/observability/policy";
import { Rejection } from "@cs-grenade/sync";

import { recordBrowserEvent } from "@/features/observability/browser";

const refusal = { reason: Schema.Option(Rejection), cause: Schema.Defect() };

class MutationSubmissionError extends Schema.TaggedError<
  MutationSubmissionError,
  { readonly brand: unique symbol }
>()("MutationSubmissionError", { cause: Schema.Defect() }) {}

class MutationDefect extends Schema.TaggedError<
  MutationDefect,
  { readonly brand: unique symbol }
>()("MutationDefect", { cause: Schema.Defect() }) {}

export class MutationClientError extends Schema.TaggedError<
  MutationClientError,
  { readonly brand: unique symbol }
>()("MutationClientError", refusal) {}

export class MutationServerError extends Schema.TaggedError<
  MutationServerError,
  { readonly brand: unique symbol }
>()("MutationServerError", refusal) {}

const syncFailure = { phase: Schema.Literals(["client", "server"]), cause: Schema.Defect() };

export class MutationSyncError extends Schema.TaggedError<
  MutationSyncError,
  { readonly brand: unique symbol }
>()("MutationSyncError", syncFailure) {}

export class MutationTransportError extends Schema.TaggedError<
  MutationTransportError,
  { readonly brand: unique symbol }
>()("MutationTransportError", syncFailure) {}

export const MutationError = Schema.Union([
  MutationSubmissionError,
  MutationDefect,
  MutationClientError,
  MutationServerError,
  MutationSyncError,
  MutationTransportError,
]);
export type MutationError = typeof MutationError.Type;

export type Mutation = Effect.Effect<void, MutationError>;

export type SyncRequest<A> = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => A;

export type SubmitMutation = SyncRequest<Mutation>;

export type MutationWorkflow = (submit: SubmitMutation) => Mutation;

const recordMutationFailure = (failure: MutationError) =>
  Effect.sync(() => recordBrowserEvent(BrowserEvent.cases.mutation.make({ error: failure._tag })));

export const mutationDefect = Effect.fnUntraced(function* (cause: unknown) {
  const failure = new MutationDefect({ cause });
  yield* Effect.annotateLogs(
    Effect.logError("Saving changes failed unexpectedly. Inspect the mutation trace."),
    { [requestFields.errorType]: failure._tag },
  );
  yield* recordMutationFailure(failure);

  return yield* failure;
});

const failureWarning = (failure: SubmissionFailure) =>
  Match.valueTags(failure, {
    MutationSubmissionError: () =>
      "An exception interrupted submission to the sync client. Inspect the mutation trace.",
    MutationClientError: ({ reason }) =>
      Option.match(reason, {
        onNone: () =>
          "The sync client rejected the changes without a recognized reason. Inspect the mutation trace.",
        onSome: (rejection) =>
          `The sync client rejected the changes (${rejection._tag}). Inspect the mutation trace.`,
      }),
    MutationServerError: ({ reason }) =>
      Option.match(reason, {
        onNone: () =>
          "The server rejected the changes without a recognized reason. Inspect the mutation trace.",
        onSome: (rejection) =>
          `The server rejected the changes (${rejection._tag}). Inspect the mutation trace.`,
      }),
    MutationSyncError: ({ phase }) =>
      `An internal Zero error interrupted the ${phase} phase of saving changes. Inspect the mutation trace.`,
    MutationTransportError: ({ phase }) =>
      `Saving changes could not be confirmed because the ${phase} promise was rejected. Inspect the mutation trace.`,
  });

const reportMutationFailure = (failure: SubmissionFailure) =>
  Effect.gen(function* () {
    yield* Effect.logWarning(failureWarning(failure));
    yield* recordMutationFailure(failure);
  }).pipe(
    Effect.annotateLogs({
      [requestFields.errorType]: failure._tag,
      ...("phase" in failure ? { phase: failure.phase } : {}),
      ...("reason" in failure && Option.isSome(failure.reason)
        ? { rejection: failure.reason.value._tag }
        : {}),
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

const decodeRejection = Schema.decodeUnknownOption(Rejection);

const checkResult = Effect.fn("Sync.checkResult")(function* (
  phase: "client" | "server",
  result: Promise<MutatorResultDetails>,
) {
  const details = yield* Effect.tryPromise({
    try: () => result,
    catch: (cause) => new MutationTransportError({ phase, cause }),
  });
  if (details.type === "error") {
    if (details.error.type === "zero") {
      return yield* new MutationSyncError({ phase, cause: details.error });
    }

    const fields = { reason: decodeRejection(details.error.details), cause: details.error };

    return yield* phase === "client"
      ? new MutationClientError(fields)
      : new MutationServerError(fields);
  }
});

export const submitMutation = Effect.fn("Sync.mutate")(function* (submit: () => MutatorResult) {
  const result = yield* Effect.try({
    try: submit,
    catch: (cause) => new MutationSubmissionError({ cause }),
  });
  yield* Effect.all([checkResult("client", result.client), checkResult("server", result.server)], {
    concurrency: "unbounded",
  });
});

type SubmissionFailure = Effect.Error<ReturnType<typeof submitMutation>>;
