import {
  createAgentSession,
  DefaultResourceLoader,
  getAgentDir,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import { Context, Effect, Layer, Schema } from "effect";

export class PiRuntimeUnavailable extends Schema.TaggedError<
  PiRuntimeUnavailable,
  { readonly brand: unique symbol }
>()("PiRuntimeUnavailable", {
  operation: Schema.tag("PiModelRuntime.load"),
  reason: Schema.tag("RuntimeUnavailable"),
  agentDir: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `Could not load Pi's models and credentials from ${this.agentDir}. Check that Pi starts in this project, then restart Traits.`;
  }
}

export class PiModelNotFound extends Schema.TaggedError<
  PiModelNotFound,
  { readonly brand: unique symbol }
>()("PiModelNotFound", {
  operation: Schema.tag("PiModelRuntime.lookup"),
  reason: Schema.tag("ModelNotFound"),
  provider: Schema.String,
  model: Schema.String,
  kind: Schema.Literals(["chat", "classifier"]),
}) {
  override get message() {
    const catalog =
      this.kind === "chat"
        ? "pi --list-models"
        : 'models.getAvailableOfType("classifier") in Pi codemode';

    return `Pi could not find the ${this.kind} model ${this.provider}/${this.model}. Choose an available model from ${catalog} and restart Traits.`;
  }
}

export class PiModelRuntime extends Context.Service<
  PiModelRuntime,
  Pick<ModelRuntime, "getModel" | "getModelOfType" | "classify" | "completeSimple">
>()("@cs-grenade/traits/PiModelRuntime") {
  // Pi registers extension providers only when an agent session loads extensions.
  static readonly layer = Layer.effect(
    PiModelRuntime,
    Effect.gen(function* () {
      const cwd = process.cwd();
      const agentDir = getAgentDir();

      const loaded = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: async () => {
            const modelRuntime = await ModelRuntime.create();
            const settingsManager = SettingsManager.create(cwd, agentDir);
            const resourceLoader = new DefaultResourceLoader({
              cwd,
              agentDir,
              settingsManager,
              noSkills: true,
              noPromptTemplates: true,
              noThemes: true,
              noContextFiles: true,
            });

            await resourceLoader.reload();

            const { session } = await createAgentSession({
              cwd,
              agentDir,
              modelRuntime,
              resourceLoader,
              settingsManager,
              sessionManager: SessionManager.inMemory(),
              noTools: "all",
            });

            return { modelRuntime, session };
          },
          catch: (cause) =>
            new PiRuntimeUnavailable({
              agentDir,
              cause,
            }),
        }),
        ({ modelRuntime, session }) =>
          Effect.promise(async () => {
            session.dispose();
            // An OAuth refresh may still be writing a rotated token.
            await modelRuntime.settleCredentialWrites();
          }),
      );

      return loaded.modelRuntime;
    }),
  );
}
