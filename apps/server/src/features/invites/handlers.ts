import { Effect, Schema } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import { InviteNotFound, InviteSecret } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";

import { limitRequests } from "@/http/limit-requests";
import { unavailable } from "@/http/unavailable";
import { previewInvite } from "./invites.ts";

const decodeSecret = Schema.decodeUnknownEffect(InviteSecret);

export const InviteHandlers = HttpApiBuilder.group(ServerApi, "invites", (handlers) =>
  handlers.handle("preview", ({ params }) =>
    Effect.gen(function* () {
      const secret = yield* decodeSecret(params.secret);

      return yield* Effect.provide(previewInvite(secret), Database.layer);
    }).pipe(
      Effect.catchTag("SchemaError", () => Effect.fail(new InviteNotFound())),
      Effect.catchTag(["ConfigError", "AdmissionPersistenceError"], unavailable),
      limitRequests,
    ),
  ),
);
