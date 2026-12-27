import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api";

import { TooManyRequests } from "./too-many-requests.ts";

export const SetupStatus = Schema.Struct({
  claimed: Schema.Boolean,
});
export type SetupStatus = typeof SetupStatus.Type;

export const Ownership = HttpApiGroup.make("ownership").add(
  HttpApiEndpoint.get("setupStatus", "/setup", {
    success: SetupStatus,
    error: [TooManyRequests, HttpApiError.ServiceUnavailableNoContent],
  }),
);
