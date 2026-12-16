import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api";

export const SetupStatus = Schema.Struct({
  claimed: Schema.Boolean,
});
export interface SetupStatus extends Schema.Schema.Type<typeof SetupStatus> {}

export const Ownership = HttpApiGroup.make("ownership").add(
  HttpApiEndpoint.get("setupStatus", "/setup", {
    success: SetupStatus,
    error: HttpApiError.ServiceUnavailableNoContent,
  }),
);
