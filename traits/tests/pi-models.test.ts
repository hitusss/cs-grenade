import type {
  AssistantMessage,
  ClassifierContext,
  ClassifierResult,
  Context as PiContext,
} from "@earendil-works/pi-ai";

import { assert, describe, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Effect, Layer, Schema, Stream } from "effect";
import { AiError, Decision, DecisionModel, LanguageModel, Prompt } from "effect/ai";

import {
  fromPiClassifierResult,
  layerPiDecisionModel,
  toPiClassifierContext,
} from "../pi-decision-model.ts";
import { layerPiLanguageModel, RESPOND_TOOL_NAME } from "../pi-language-model.ts";
import { PiModelNotFound, PiModelRuntime } from "../pi-model-runtime.ts";

const chatModel = { provider: "cliproxyapi", id: "gpt-6.3-astra" };
const decisionModel = { provider: "openrouter", id: "~typesafe/jev-latest" };

const assistantMessage = (fields: Partial<AssistantMessage>): AssistantMessage => ({
  role: "assistant",
  content: [],
  api: "openai-responses",
  provider: chatModel.provider,
  model: chatModel.id,
  usage: {
    input: 10,
    output: 5,
    cacheRead: 2,
    cacheWrite: 0,
    totalTokens: 17,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  },
  stopReason: "stop",
  timestamp: 0,
  ...fields,
});

const piRuntime = (answers: {
  readonly message?: AssistantMessage;
  readonly classification?: ClassifierResult;
}) => {
  const contexts: PiContext[] = [];
  const classifierContexts: ClassifierContext[] = [];
  const layer = Layer.succeed(
    PiModelRuntime,
    PiModelRuntime.of({
      getModel: ((provider: string, id: string) =>
        provider === chatModel.provider && id === chatModel.id
          ? chatModel
          : undefined) as PiModelRuntime["Service"]["getModel"],
      getModelOfType: ((_type: string, provider: string, id: string) =>
        provider === decisionModel.provider && id === decisionModel.id
          ? decisionModel
          : undefined) as PiModelRuntime["Service"]["getModelOfType"],
      completeSimple: async (_model, context) => {
        contexts.push(context);
        return answers.message ?? assistantMessage({});
      },
      classify: async (_model, context) => {
        classifierContexts.push(context);
        return (
          answers.classification ?? {
            api: "typesafe-system-one",
            provider: decisionModel.provider,
            model: decisionModel.id,
            answers: {},
            stopReason: "stop",
            timestamp: 0,
          }
        );
      },
    }),
  );

  return { contexts, classifierContexts, layer };
};

const Split = Schema.Struct({ traits: Schema.Array(Schema.String) });

const splitPrompt = Prompt.make([
  { role: "system", content: "Split the text into standalone rules." },
  { role: "user", content: [{ type: "text", text: "Use Option and never use null." }] },
]);

const languageModel = (runtime: ReturnType<typeof piRuntime>) =>
  Layer.provide(
    layerPiLanguageModel({ provider: chatModel.provider, model: chatModel.id }),
    runtime.layer,
  );

const classifier = (runtime: ReturnType<typeof piRuntime>) =>
  Layer.provide(
    layerPiDecisionModel({ provider: decisionModel.provider, model: decisionModel.id }),
    runtime.layer,
  );

describe("layerPiLanguageModel", () => {
  it.effect("generates an object from the respond tool call", () => {
    const runtime = piRuntime({
      message: assistantMessage({
        stopReason: "toolUse",
        content: [
          {
            type: "toolCall",
            id: "call",
            name: RESPOND_TOOL_NAME,
            arguments: { traits: ["Use Option.", "Never use null."] },
          },
        ],
      }),
    });
    return Effect.gen(function* () {
      const response = yield* LanguageModel.generateObject({ prompt: splitPrompt, schema: Split });
      assert.deepStrictEqual(response.value, { traits: ["Use Option.", "Never use null."] });
      const [context] = runtime.contexts;
      assert.strictEqual(context?.systemPrompt, "Split the text into standalone rules.");
      assert.deepStrictEqual(context?.messages, [
        { role: "user", content: "Use Option and never use null.", timestamp: 0 },
      ]);
      assert.lengthOf(context?.tools ?? [], 1);
      const tool = context?.tools?.[0];
      assert.strictEqual(tool?.name, RESPOND_TOOL_NAME);
      assert.deepStrictEqual(tool?.constrainedSampling, { type: "json_schema", strict: "require" });
    }).pipe(Effect.provide(languageModel(runtime)));
  });

  it.effect("generates text without a respond tool", () => {
    const runtime = piRuntime({
      message: assistantMessage({ content: [{ type: "text", text: "Hello." }] }),
    });
    return Effect.gen(function* () {
      const response = yield* LanguageModel.generateText({ prompt: "Say hello." });
      assert.strictEqual(response.text, "Hello.");
      assert.isUndefined(runtime.contexts[0]?.tools);
    }).pipe(Effect.provide(languageModel(runtime)));
  });

  it.effect("streams one text block followed by the finish reason", () => {
    const runtime = piRuntime({
      message: assistantMessage({
        content: [
          { type: "text", text: "One" },
          { type: "text", text: " two" },
        ],
      }),
    });

    return Effect.gen(function* () {
      const parts = yield* Stream.runCollect(LanguageModel.streamText({ prompt: "Count." }));

      const [start, delta, end, finish] = parts;
      assert.lengthOf(parts, 4);
      assert.strictEqual(start?.type, "text-start");
      assert(delta?.type === "text-delta");
      assert.strictEqual(end?.type, "text-end");
      assert(finish?.type === "finish");
      assert.strictEqual(delta.delta, "One two");
      assert.strictEqual(finish.reason, "stop");
    }).pipe(Effect.provide(languageModel(runtime)));
  });

  it.effect("labels each turn of a longer conversation", () => {
    const runtime = piRuntime({});
    return Effect.gen(function* () {
      yield* LanguageModel.generateText({
        prompt: Prompt.make([
          { role: "user", content: [{ type: "text", text: "First." }] },
          { role: "assistant", content: [{ type: "text", text: "Noted." }] },
          { role: "user", content: [{ type: "text", text: "Second." }] },
        ]),
      });
      assert.deepStrictEqual(runtime.contexts[0]?.messages, [
        {
          role: "user",
          content: "User:\nFirst.\n\nAssistant:\nNoted.\n\nUser:\nSecond.",
          timestamp: 0,
        },
      ]);
    }).pipe(Effect.provide(languageModel(runtime)));
  });

  it.effect("reports a canceled request without treating it as a provider response error", () => {
    const runtime = piRuntime({ message: assistantMessage({ stopReason: "aborted" }) });
    return Effect.gen(function* () {
      const error = yield* Effect.flip(LanguageModel.generateText({ prompt: "Hi." }));
      assert(error.reason._tag === "InternalProviderError");
      assert.strictEqual(error.reason.metadata.reason, "aborted");
      assert.include(error.reason.description, "was canceled");
    }).pipe(Effect.provide(languageModel(runtime)));
  });

  it.effect("rejects non-text input before sending a request", () => {
    const runtime = piRuntime({});
    return Effect.gen(function* () {
      const prompt = Prompt.make([
        { role: "user", content: [{ type: "file", mediaType: "image/png", data: "AA==" }] },
      ]);
      const error = yield* Effect.flip(LanguageModel.generateText({ prompt }));
      assert(error.reason._tag === "InvalidRequestError");
      assert.strictEqual(error.reason.constraint, "PiNonTextPartUnsupported");
      assert.include(error.reason.description, "file");
      assert.lengthOf(runtime.contexts, 0);
    }).pipe(Effect.provide(languageModel(runtime)));
  });

  it.effect("reports a failed Pi request", () => {
    const runtime = piRuntime({
      message: assistantMessage({ stopReason: "error", errorMessage: "Unauthorized" }),
    });
    return Effect.gen(function* () {
      const error = yield* Effect.flip(LanguageModel.generateText({ prompt: "Hi." }));

      const { provider, id: model } = chatModel;
      deepStrictEqual(
        error,
        AiError.make({
          module: "PiLanguageModel",
          method: "generateText",
          reason: new AiError.InternalProviderError({
            metadata: { provider, model, reason: "error" },
            description: `The request to ${provider}/${model} failed: Unauthorized. Check the model's availability in Pi before retrying.`,
          }),
        }),
      );
    }).pipe(Effect.provide(languageModel(runtime)));
  });

  it.effect("fails to build for a model Pi does not know", () =>
    Effect.gen(function* () {
      const missing = layerPiLanguageModel({ provider: chatModel.provider, model: "missing" });
      const error = yield* missing.pipe(
        Layer.provide(piRuntime({}).layer),
        Layer.build,
        Effect.scoped,
        Effect.flip,
      );

      deepStrictEqual(
        error,
        new PiModelNotFound({ provider: chatModel.provider, model: "missing", kind: "chat" }),
      );
    }),
  );
});

const Assessment = Decision.make({
  input: Schema.Struct({ source: Schema.String }),
  decisions: {
    assessment: Decision.classify({
      instructions: "Does the source follow the trait?",
      criteria: { follows: "It follows the trait", violates: null },
    }),
    urgent: Decision.probability({ instructions: "The violation needs a fix now" }),
  },
});

describe("layerPiDecisionModel", () => {
  it.effect("wraps array input and translates rating questions and scores", () =>
    Effect.gen(function* () {
      const context = toPiClassifierContext({
        state: ["first", "second"],
        decisions: {
          quality: Decision.rate({ instructions: "Rate the text", criteria: ["Low", "High"] }),
        },
      });
      assert.deepStrictEqual(context, {
        state: { input: ["first", "second"] },
        questions: {
          quality: { type: "score", instructions: "Rate the text", criteria: ["Low", "High"] },
        },
      });

      const { answers } = yield* fromPiClassifierResult({
        api: "typesafe-system-one",
        provider: decisionModel.provider,
        model: decisionModel.id,
        answers: { quality: { type: "score", score: 1, confidence: 0.8 } },
        stopReason: "stop",
        timestamp: 0,
      });

      assert.deepStrictEqual(answers.quality, { _tag: "Rate", rating: 1, confidence: 0.8 });
    }),
  );

  it.effect("asks Pi's classifier and returns its answers", () => {
    const runtime = piRuntime({
      classification: {
        api: "typesafe-system-one",
        provider: decisionModel.provider,
        model: decisionModel.id,
        answers: {
          assessment: {
            type: "choice",
            choice: "violates",
            probabilities: { follows: 0.1, violates: 0.9 },
            confidence: 0.9,
          },
          urgent: { type: "bool", probability: 0.2 },
        },
        stopReason: "stop",
        timestamp: 0,
      },
    });
    return Effect.gen(function* () {
      const { answers } = yield* DecisionModel.decide(Assessment, {
        input: { source: "const x = null" },
      });
      assert.strictEqual(answers.assessment.label, "violates");
      assert.strictEqual(answers.urgent.probability, 0.2);
      assert.deepStrictEqual(runtime.classifierContexts[0], {
        state: { source: "const x = null" },
        questions: {
          assessment: {
            type: "choice",
            instructions: "Does the source follow the trait?",
            criteria: { follows: "It follows the trait", violates: "violates" },
          },
          urgent: {
            type: "bool",
            instructions: "The violation needs a fix now",
            criteria: { true: "True", false: "False" },
          },
        },
      });
    }).pipe(Effect.provide(classifier(runtime)));
  });

  it.effect("reports a failed classification", () => {
    const runtime = piRuntime({
      classification: {
        api: "typesafe-system-one",
        provider: decisionModel.provider,
        model: decisionModel.id,
        answers: {},
        stopReason: "error",
        errorMessage: "Insufficient credits",
        timestamp: 0,
      },
    });
    return Effect.gen(function* () {
      const error = yield* Effect.flip(DecisionModel.decide(Assessment, { input: { source: "" } }));

      const { provider, id: model } = decisionModel;
      deepStrictEqual(
        error,
        AiError.make({
          module: "PiDecisionModel",
          method: "decide",
          reason: new AiError.InternalProviderError({
            metadata: { provider, model, reason: "error" },
            description: `The request to ${provider}/${model} failed: Insufficient credits. Check the model's availability in Pi before retrying.`,
          }),
        }),
      );
    }).pipe(Effect.provide(classifier(runtime)));
  });
});
