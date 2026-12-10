import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as Schema from "effect/Schema";

export const SetupStatus = Schema.Struct({
  claimed: Schema.Boolean,
});
export type SetupStatus = typeof SetupStatus.Type;

export const Ownership = HttpApiGroup.make("ownership").add(
  HttpApiEndpoint.get("setupStatus", "/setup", { success: SetupStatus }),
);
