import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import { Effect } from "effect";

import { isPersistentStage } from "./stage.ts";

export const MediaBucket = Effect.gen(function* () {
  const { stage } = yield* Alchemy.Stack;
  const protect = RemovalPolicy.protect(isPersistentStage(stage));

  return yield* protect(Cloudflare.R2.Bucket("Media"));
});
