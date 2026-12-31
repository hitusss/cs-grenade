import { Effect } from "effect";

import { migratedPGlite } from "@cs-grenade/db/testing";

export const scopedPGlite = Effect.acquireRelease(Effect.sync(migratedPGlite), (client) =>
  Effect.promise(() => client.close()),
);
