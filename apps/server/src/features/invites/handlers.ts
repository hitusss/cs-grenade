import { Effect, Schema } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import { InviteId, InviteNotFound } from "@cs-grenade/contracts/invites";

import { InviteServices } from "@/http/request-services";
import { unavailable } from "@/http/unavailable";
import { previewInvite } from "./invites.ts";

const decodeId = Schema.decodeUnknownEffect(InviteId);

export const InviteHandlers = HttpApiBuilder.group(ServerApi, "invites", (handlers) =>
  handlers.handle("preview", ({ params }) =>
    decodeId(params.inviteId).pipe(
      Effect.mapError(() => new InviteNotFound()),
      Effect.flatMap((id) => previewInvite(id).pipe(Effect.provide(InviteServices))),
      Effect.catchTag(["ConfigError", "InviteLookupError"], unavailable),
    ),
  ),
);
