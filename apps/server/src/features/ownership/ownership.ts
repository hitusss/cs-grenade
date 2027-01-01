import { Effect } from "effect";

import { hasOwner } from "@cs-grenade/auth";
import { Database } from "@cs-grenade/db";

import { operations } from "./telemetry-names.ts";

export const setupStatus = Effect.gen(function* () {
  const database = yield* Database;
  const claimed = yield* hasOwner(database);

  return { claimed };
}).pipe(Effect.withSpan(operations.setup));
