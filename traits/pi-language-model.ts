import type {
  AssistantMessage,
  Context,
  StopReason,
  ThinkingLevel,
  Tool as PiTool,
  ToolCall,
} from "@earendil-works/pi-ai";

import { Array, Clock, Data, Effect, Layer, Option, pipe, Schema, Stream } from "effect";
import {
  AiError,
  IdGenerator,
  LanguageModel,
  OpenAiStructuredOutput,
  type Prompt,
  type Response,
  Tool,
} from "effect/ai";

import { PiModelNotFound, PiModelRuntime } from "./pi-model-runtime.ts";
import { reportProviderFailure, requestFailed, responseFailed } from "./pi-provider-error.ts";

const MODULE = "PiLanguageModel";

// Pi has no response-format option, so structured output is a strict call to this tool.
export const RESPOND_TOOL_NAME = "respond";

class PiToolMessageUnsupported extends Data.TaggedError("PiToolMessageUnsupported") {}

class PiNonTextPartUnsupported extends Data.TaggedError("PiNonTextPartUnsupported")<{
  role: "user" | "assistant";
  part: string;
}> {}

class PiToolsUnsupported extends Data.TaggedError("PiToolsUnsupported") {}

class PiSchemaConversionFailed extends Schema.TaggedError<
  PiSchemaConversionFailed,
  { readonly brand: unique symbol }
>()("PiSchemaConversionFailed", { cause: Schema.Defect() }) {}

const speaker = { user: "User", assistant: "Assistant" };

// Pi requires provider metadata to replay assistant turns.
const toPiContext = (prompt: Prompt.Prompt) =>
  Effect.gen(function* () {
    const systemTexts: string[] = [];
    const turns: { readonly role: "user" | "assistant"; readonly text: string }[] = [];

    for (const message of prompt.content) {
      if (message.role === "system") {
        systemTexts.push(message.content);
        continue;
      }

      if (message.role === "tool") {
        return yield* new PiToolMessageUnsupported();
      }

      const texts: string[] = [];
      for (const part of message.content) {
        if (part.type !== "text") {
          return yield* new PiNonTextPartUnsupported({ role: message.role, part: part.type });
        }

        texts.push(part.text);
      }

      turns.push({ role: message.role, text: Array.join(texts, "\n") });
    }

    const userText = Array.match(turns, {
      onEmpty: () => "",
      onNonEmpty: (messages) =>
        messages.length === 1 && messages[0].role === "user"
          ? messages[0].text
          : pipe(
              messages,
              Array.map((turn) => `${speaker[turn.role]}:\n${turn.text}`),
              Array.join("\n\n"),
            ),
    });
    const timestamp = yield* Clock.currentTimeMillis;

    return {
      ...Array.match(systemTexts, {
        onEmpty: () => ({}),
        onNonEmpty: (texts) => ({ systemPrompt: Array.join(texts, "\n\n") }),
      }),
      messages: [{ role: "user", content: userText, timestamp }],
    } satisfies Context;
  });

const toRespondTool = ({
  responseFormat,
}: Pick<LanguageModel.ProviderOptions, "responseFormat">): Effect.Effect<
  Option.Option<PiTool>,
  PiSchemaConversionFailed
> => {
  if (responseFormat.type === "text") {
    return Effect.succeedNone;
  }

  return Effect.try({
    try: () =>
      Option.some<PiTool>({
        name: RESPOND_TOOL_NAME,
        description: `Return the ${responseFormat.objectName} result. Always answer by calling this tool exactly once.`,
        parameters: Tool.getJsonSchemaFromSchema(responseFormat.schema, {
          transformer: OpenAiStructuredOutput.toCodecOpenAI,
        }),
        constrainedSampling: { type: "json_schema", strict: "require" },
      }),
    catch: (cause) => new PiSchemaConversionFailed({ cause }),
  });
};

const prepareRequest = (providerOptions: LanguageModel.ProviderOptions) =>
  Effect.gen(function* () {
    if (Array.isReadonlyArrayNonEmpty(providerOptions.tools)) {
      return yield* new PiToolsUnsupported();
    }

    const context = yield* toPiContext(providerOptions.prompt);
    const respondTool = yield* toRespondTool(providerOptions);

    return Option.match(respondTool, {
      onNone: () => context,
      onSome: (tool) => ({ ...context, tools: [tool] }),
    });
  });

const reportInputFailure = (method: string) => {
  const report = (reason: AiError.AiErrorReason) =>
    Effect.fail(AiError.make({ module: MODULE, method, reason }));
  return (request: ReturnType<typeof prepareRequest>) =>
    Effect.catchTags(request, {
      PiToolMessageUnsupported: () =>
        report(
          new AiError.InvalidRequestError({
            parameter: "prompt",
            constraint: "PiToolMessageUnsupported",
            description:
              "Pi could not send the prompt because it contains a tool message. Replace it with text and retry.",
          }),
        ),
      PiNonTextPartUnsupported: ({ role, part }) =>
        report(
          new AiError.InvalidRequestError({
            parameter: "prompt",
            constraint: "PiNonTextPartUnsupported",
            description: `Pi could not send the prompt because a ${role} message contains a ${part} part. Replace it with text and retry.`,
          }),
        ),
      PiToolsUnsupported: () =>
        report(
          new AiError.InvalidRequestError({
            parameter: "tools",
            constraint: "PiToolsUnsupported",
            description:
              "This Pi adapter cannot run the requested tools. Send the request without tools.",
          }),
        ),
      PiSchemaConversionFailed: ({ cause }) =>
        report(
          new AiError.UnsupportedSchemaError({
            description: `Pi could not prepare the response schema: ${cause instanceof Error ? cause.message : globalThis.String(cause)}. Correct the schema and retry.`,
          }),
        ),
    });
};

const finishReasons: globalThis.Record<StopReason, Response.FinishReason> = {
  stop: "stop",
  toolUse: "stop",
  length: "length",
  error: "error",
  aborted: "other",
  pending: "unknown",
  deferred: "unknown",
};

type CompletedResponse = [Response.TextPartEncoded, Response.FinishPartEncoded];

const replayCompletion = ([{ text }, finish]: CompletedResponse, id: string) =>
  Stream.fromIterable<Response.StreamPartEncoded>([
    { type: "text-start", id },
    { type: "text-delta", id, delta: text },
    { type: "text-end", id },
    finish,
  ]);

const toResponseParts = (message: AssistantMessage) => {
  if (message.stopReason === "error" || message.stopReason === "aborted") {
    return Effect.fail(
      responseFailed(message, { reason: message.stopReason, cause: message.errorMessage }),
    );
  }

  const respondCall = Array.findFirst(
    message.content,
    (part): part is ToolCall => part.type === "toolCall" && part.name === RESPOND_TOOL_NAME,
  );
  const text = Option.match(respondCall, {
    onSome: (call) => JSON.stringify(call.arguments),
    onNone: () =>
      pipe(
        message.content,
        Array.filter((part) => part.type === "text"),
        Array.map((part) => part.text),
        Array.join(""),
      ),
  });
  const { usage } = message;

  return Effect.succeed<CompletedResponse>([
    { type: "text", text },
    {
      type: "finish",
      reason: finishReasons[message.stopReason],
      usage: {
        inputTokens: {
          uncached: usage.input,
          cacheRead: usage.cacheRead,
          cacheWrite: usage.cacheWrite,
          total: usage.input + usage.cacheRead + usage.cacheWrite,
        },
        outputTokens: { total: usage.output, reasoning: usage.reasoning },
      },
    },
  ]);
};

export interface PiLanguageModelOptions {
  readonly provider: string;
  readonly model: string;
  readonly thinkingLevel?: ThinkingLevel | undefined;
}

export const layerPiLanguageModel = (options: PiLanguageModelOptions) =>
  Layer.effect(
    LanguageModel.LanguageModel,
    Effect.gen(function* () {
      const runtime = yield* PiModelRuntime;
      const model = runtime.getModel(options.provider, options.model);
      if (model === undefined) {
        return yield* new PiModelNotFound({
          provider: options.provider,
          model: options.model,
          kind: "chat",
        });
      }

      const generate = (method: string, providerOptions: LanguageModel.ProviderOptions) =>
        Effect.gen(function* () {
          const context = yield* prepareRequest(providerOptions).pipe(reportInputFailure(method));

          return yield* Effect.gen(function* () {
            const message = yield* Effect.tryPromise({
              try: (signal) =>
                runtime.completeSimple(model, context, {
                  signal,
                  ...(options.thinkingLevel === undefined
                    ? {}
                    : { reasoning: options.thinkingLevel }),
                }),
              catch: (cause) => requestFailed(options, cause),
            });

            return yield* toResponseParts(message);
          }).pipe(reportProviderFailure({ module: MODULE, method }));
        }).pipe(Effect.withSpan(`${MODULE}.${method}`, { attributes: { model: options.model } }));

      return yield* LanguageModel.make({
        codecTransformer: OpenAiStructuredOutput.toCodecOpenAI,
        generateText: (providerOptions) => generate("generateText", providerOptions),
        streamText: (providerOptions) =>
          Stream.unwrap(
            Effect.gen(function* () {
              const parts = yield* generate("streamText", providerOptions);
              const ids = yield* IdGenerator.IdGenerator;
              const id = yield* ids.generateId();

              return replayCompletion(parts, id);
            }),
          ),
      });
    }),
  );
