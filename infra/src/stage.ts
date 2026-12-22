import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Effect, Layer } from "effect";

export const isPersistentStage = (stage: string) => stage === "prod" || stage === "staging";

export const isLocalRun = Effect.map(Alchemy.AlchemyContext, (context) => context.dev);

export const stageState = Layer.unwrap(
  Effect.gen(function* () {
    const local = yield* isLocalRun;

    if (local) {
      return Alchemy.localState();
    } else {
      const stage = yield* Alchemy.Stage;

      return stage.startsWith("dev_") ? Alchemy.localState() : Cloudflare.state();
    }
  }),
);
