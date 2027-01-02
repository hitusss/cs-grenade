import type { SyncContext, SyncSchema } from "@cs-grenade/sync";
import type {
  MutateRequest,
  MutatorResult,
  MutatorResultDetails,
  MutatorResultErrorDetails,
  ReadonlyJSONValue,
} from "@rocicorp/zero";

import { Effect, Option, Schema } from "effect";

import { BrowserEvent, MutationPhase } from "@cs-grenade/contracts/observability";
import { operationField } from "@cs-grenade/observability/dependency";
import { requestFields } from "@cs-grenade/observability/policy";
import { Rejection } from "@cs-grenade/sync";

import { recordBrowserEvent, recordBrowserException } from "@/features/observability/browser";

const phaseFailure = { phase: MutationPhase, cause: Schema.Defect() };

export const MutationFailure = Schema.TaggedUnion({
  SubmissionFailed: { cause: Schema.Defect() },
  WorkflowCrashed: { cause: Schema.Defect() },
  Refused: { phase: MutationPhase, rejection: Rejection },
  MutatorFailed: phaseFailure,
  SyncFailed: phaseFailure,
  ConfirmationFailed: phaseFailure,
});
export type MutationFailure = typeof MutationFailure.Type;

export class MutationError extends Schema.TaggedError<
  MutationError,
  { readonly brand: unique symbol }
>()("MutationError", { reason: MutationFailure }) {}

export type Mutation<A = void> = Effect.Effect<A, MutationError>;

type SyncRequest<A> = <TInput extends ReadonlyJSONValue | undefined>(
  request: MutateRequest<TInput, SyncSchema, SyncContext, unknown>,
) => A;

type SubmitMutation = SyncRequest<Mutation>;

export type MutationWorkflow<A = void> = (submit: SubmitMutation) => Mutation<A>;

const failedOnDevice = MutationFailure.isAnyOf(["SubmissionFailed", "WorkflowCrashed"]);

const phaseOf = (reason: MutationFailure): MutationPhase =>
  failedOnDevice(reason) ? "client" : reason.phase;

const recordMutationFailure = (reason: MutationFailure) =>
  Effect.sync(() =>
    recordBrowserEvent(
      BrowserEvent.cases.mutation.make({ reason: reason._tag, phase: phaseOf(reason) }),
    ),
  );

export const mutationDefect = Effect.fnUntraced(function* (cause: unknown) {
  const reason = MutationFailure.cases.WorkflowCrashed.make({ cause });
  yield* Effect.annotateLogs(
    Effect.logError(
      "Saving changes failed unexpectedly. Inspect the browser exception reported with it.",
    ),
    { [requestFields.errorType]: reason._tag },
  );
  yield* recordMutationFailure(reason);
  yield* Effect.sync(() => recordBrowserException("error", cause));

  return yield* new MutationError({ reason });
});

const reportMutationFailure = ({ reason }: MutationError) =>
  Effect.gen(function* () {
    yield* Effect.logWarning(
      "Saving changes failed or could not be confirmed. Inspect the error type, phase and rejection logged with this message.",
    );
    yield* recordMutationFailure(reason);
  }).pipe(
    Effect.annotateLogs({
      [requestFields.errorType]: reason._tag,
      phase: phaseOf(reason),
      ...(MutationFailure.guards.Refused(reason) ? { rejection: reason.rejection._tag } : {}),
    }),
  );

export const runMutation = <A>(workflow: MutationWorkflow<A>, send: SyncRequest<MutatorResult>) =>
  Effect.suspend(() =>
    workflow((request) =>
      submitMutation(() => send(request)).pipe(
        Effect.tapError(reportMutationFailure),
        Effect.annotateLogs({ [operationField]: request.mutator.mutatorName }),
      ),
    ),
  ).pipe(Effect.catchDefect(mutationDefect));

const decodeRejection = Schema.decodeUnknownOption(Rejection);

const failureOf = (
  error: MutatorResultErrorDetails["error"],
  phase: MutationPhase,
): MutationFailure => {
  if (error.type === "zero") {
    return MutationFailure.cases.SyncFailed.make({ phase, cause: error });
  }

  return Option.match(decodeRejection(error.details), {
    onNone: () => MutationFailure.cases.MutatorFailed.make({ phase, cause: error }),
    onSome: (rejection) => MutationFailure.cases.Refused.make({ phase, rejection }),
  });
};

const checkResult = Effect.fn("Sync.checkResult")(function* (
  phase: MutationPhase,
  result: Promise<MutatorResultDetails>,
) {
  const details = yield* Effect.tryPromise({
    try: () => result,
    catch: (cause) =>
      new MutationError({
        reason: MutationFailure.cases.ConfirmationFailed.make({ phase, cause }),
      }),
  });
  if (details.type === "error") {
    return yield* new MutationError({ reason: failureOf(details.error, phase) });
  }
});

export const submitMutation = Effect.fn("Sync.mutate")(function* (submit: () => MutatorResult) {
  const result = yield* Effect.try({
    try: submit,
    catch: (cause) =>
      new MutationError({ reason: MutationFailure.cases.SubmissionFailed.make({ cause }) }),
  });
  yield* Effect.all([checkResult("client", result.client), checkResult("server", result.server)], {
    concurrency: "unbounded",
  });
});
