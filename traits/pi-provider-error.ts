import { Effect, Schema } from "effect";
import { AiError } from "effect/ai";

const PiModel = Schema.Struct({ provider: Schema.String, model: Schema.String });
type PiModel = typeof PiModel.Type;

const PiProviderFailure = Schema.TaggedUnion({
  PiRequestCanceled: PiModel.fields,
  PiRequestFailed: { ...PiModel.fields, cause: Schema.Unknown },
  PiResponseFailed: { ...PiModel.fields, cause: Schema.UndefinedOr(Schema.String) },
});
type PiProviderFailure = typeof PiProviderFailure.Type;

export const requestFailed = ({ provider, model }: PiModel, cause: unknown) =>
  PiProviderFailure.cases.PiRequestFailed.make({ provider, model, cause });

export const responseFailed = (
  { provider, model }: PiModel,
  { reason, cause }: { readonly reason: "error" | "aborted"; readonly cause: string | undefined },
) =>
  reason === "aborted"
    ? PiProviderFailure.cases.PiRequestCanceled.make({ provider, model })
    : PiProviderFailure.cases.PiResponseFailed.make({ provider, model, cause });

const detail = (cause: unknown) => {
  const message = cause instanceof Error ? cause.message : cause;
  return typeof message === "string" && message.trim() ? message : "Pi returned no error details";
};

export const reportProviderFailure = ({
  module,
  method,
}: {
  readonly module: string;
  readonly method: string;
}) => {
  const report = (metadata: PiModel & { reason: string }, description: string) =>
    Effect.fail(
      AiError.make({
        module,
        method,
        reason: new AiError.InternalProviderError({ metadata, description }),
      }),
    );

  return <A, R>(effect: Effect.Effect<A, PiProviderFailure, R>) =>
    Effect.catchTags(effect, {
      PiRequestCanceled: ({ provider, model }) =>
        report(
          { provider, model, reason: "aborted" },
          `The request to ${provider}/${model} was canceled. Run it again to get a response.`,
        ),
      PiRequestFailed: ({ provider, model, cause }) =>
        report(
          { provider, model, reason: "requestFailed" },
          `Pi could not complete the request to ${provider}/${model}: ${detail(cause)}. Check the model's availability in Pi before retrying.`,
        ),
      PiResponseFailed: ({ provider, model, cause }) =>
        report(
          { provider, model, reason: "error" },
          `The request to ${provider}/${model} failed: ${detail(cause)}. Check the model's availability in Pi before retrying.`,
        ),
    });
};
