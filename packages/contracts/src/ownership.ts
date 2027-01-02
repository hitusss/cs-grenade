import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { ServiceUnavailable } from "./service-unavailable.ts";
import { TooManyRequests } from "./too-many-requests.ts";

const SetupStatus = Schema.Struct({
  claimed: Schema.Boolean,
});

export const Ownership = HttpApiGroup.make("ownership").add(
  HttpApiEndpoint.get("setupStatus", "/setup", {
    success: SetupStatus,
    error: [TooManyRequests, ServiceUnavailable],
  }),
);
