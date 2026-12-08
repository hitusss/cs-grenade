import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export const isPersistentStage = (stage: string) => stage === "prod" || stage === "staging";

export const isLocalRun = Effect.map(Alchemy.AlchemyContext, (context) => context.dev);

export const stageState = Layer.unwrap(
  Effect.gen(function* () {
    const local = (yield* isLocalRun) || (yield* Alchemy.Stage).startsWith("dev_");
    return local ? Alchemy.localState() : Cloudflare.state();
  }),
);
