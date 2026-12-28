import type {
  ClassifierAnswer,
  ClassifierContext,
  ClassifierQuestion,
  ClassifierResult,
} from "@earendil-works/pi-ai";

import { Array, Data, Effect, Layer, Match, Predicate, Record, Schema } from "effect";
import { type Decision, DecisionModel } from "effect/ai";

import { PiModelNotFound, PiModelRuntime } from "./pi-model-runtime.ts";
import { reportProviderFailure, requestFailed, responseFailed } from "./pi-provider-error.ts";

const MODULE = "PiDecisionModel";

type PiDecision = Exclude<Decision.Any, Decision.Locate>;

// Pi questions take text, so structured descriptions are sent as JSON.
const toPiText = (description: Decision.Description) =>
  Predicate.isString(description) ? description : JSON.stringify(description);

const toPiQuestion = Match.typeTags<PiDecision, ClassifierQuestion>()({
  Classify: (decision) => ({
    type: "choice",
    instructions: toPiText(decision.instructions),
    criteria: Record.map(decision.criteria, (description, label) =>
      description === null ? label : toPiText(description),
    ),
  }),
  Rate: (decision) => ({
    type: "score",
    instructions: toPiText(decision.instructions),
    criteria: Array.map(decision.criteria, (level) => toPiText(level.description)),
  }),
  Probability: (decision) => ({
    type: "bool",
    instructions: toPiText(decision.instructions),
    criteria:
      decision.criteria === undefined
        ? { true: "True", false: "False" }
        : { true: toPiText(decision.criteria.true), false: toPiText(decision.criteria.false) },
  }),
});

const isJsonObject = Schema.is(Schema.JsonObject);

// Pi decision models take a JSON object as state, so other JSON values are wrapped in one.
export const toPiClassifierContext = (
  options: DecisionModel.ProviderOptions<PiDecision>,
): ClassifierContext => {
  const questions = Record.map(options.decisions, toPiQuestion);
  const state = isJsonObject(options.state) ? options.state : { input: options.state };

  return { state, questions };
};

const ProviderAnswer = Data.taggedEnum<DecisionModel.ProviderAnswer>();

// Pi score answers carry no distribution, so `decideSettled` reports rate decisions as `NoDistribution`.
const toProviderAnswer = Match.type<ClassifierAnswer>().pipe(
  Match.withReturnType<DecisionModel.ProviderAnswer>(),
  Match.discriminatorsExhaustive("type")({
    choice: ({ choice, probabilities, confidence }) =>
      ProviderAnswer.Classify({ label: choice, probabilities, confidence }),
    score: ({ score, confidence }) => ProviderAnswer.Rate({ rating: score, confidence }),
    bool: ({ probability }) => ProviderAnswer.Probability({ probability }),
  }),
);

export const fromPiClassifierResult = (result: ClassifierResult) => {
  if (result.stopReason !== "stop") {
    return Effect.fail(
      responseFailed(result, { reason: result.stopReason, cause: result.errorMessage }),
    );
  }

  return Effect.succeed<DecisionModel.ProviderResponse>({
    answers: Record.map(result.answers, toProviderAnswer),
    usage: { inputTokens: result.usage?.input, outputTokens: result.usage?.output },
    id: result.responseId,
    modelId: result.model,
  });
};

export interface PiDecisionModelOptions {
  readonly provider: string;
  readonly model: string;
}

export const layerPiDecisionModel = (options: PiDecisionModelOptions) =>
  Layer.effect(
    DecisionModel.DecisionModel,
    Effect.gen(function* () {
      const runtime = yield* PiModelRuntime;
      const model = runtime.getModelOfType("classifier", options.provider, options.model);
      if (model === undefined) {
        return yield* new PiModelNotFound({
          provider: options.provider,
          model: options.model,
          kind: "classifier",
        });
      }

      return yield* DecisionModel.make({
        probabilityPrecision: 2,
        decide: (providerOptions) =>
          Effect.gen(function* () {
            const result = yield* Effect.tryPromise({
              try: (signal) =>
                runtime.classify(model, toPiClassifierContext(providerOptions), { signal }),
              catch: (cause) => requestFailed(options, cause),
            });

            return yield* fromPiClassifierResult(result);
          }).pipe(
            reportProviderFailure({ module: MODULE, method: "decide" }),
            Effect.withSpan(`${MODULE}.decide`, { attributes: { model: options.model } }),
          ),
      });
    }),
  );
