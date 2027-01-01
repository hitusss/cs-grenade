import { Option, Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { ClientChosenId } from "./client-chosen-id.ts";
import { ServiceUnavailable } from "./service-unavailable.ts";
import { TooManyRequests } from "./too-many-requests.ts";

export const InviteId = ClientChosenId.pipe(Schema.brand("InviteId"));
export type InviteId = typeof InviteId.Type;

export const inviteSecretBytes = 16;
const inviteSecretMinLength = Math.ceil((inviteSecretBytes * 8) / 6);

export const InviteSecret = Schema.String.pipe(
  Schema.check(
    Schema.isPattern(new globalThis.RegExp(`^[A-Za-z0-9_-]{${inviteSecretMinLength},64}$`)),
  ),
  Schema.brand("InviteSecret"),
);
export type InviteSecret = typeof InviteSecret.Type;

export const InviteSecretHash = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
  Schema.brand("InviteSecretHash"),
);
export type InviteSecretHash = typeof InviteSecretHash.Type;

export const inviteLifetimes = ["30m", "1h", "6h", "12h", "1d", "7d", "never"] as const;
export const InviteLifetime = Schema.Literals(inviteLifetimes);
export type InviteLifetime = typeof InviteLifetime.Type;

const lifetimeMillis: globalThis.Record<InviteLifetime, Option.Option<number>> = {
  "30m": Option.some(30 * 60_000),
  "1h": Option.some(60 * 60_000),
  "6h": Option.some(6 * 60 * 60_000),
  "12h": Option.some(12 * 60 * 60_000),
  "1d": Option.some(24 * 60 * 60_000),
  "7d": Option.some(7 * 24 * 60 * 60_000),
  never: Option.none(),
};

export const inviteExpirationOf = (lifetime: InviteLifetime, now: number): Option.Option<number> =>
  Option.map(lifetimeMillis[lifetime], (millis) => now + millis);

export const InvitePreview = Schema.Struct({
  expiresAt: Schema.NullOr(Schema.DateTimeUtcFromMillis),
});
export type InvitePreview = typeof InvitePreview.Type;

export class InviteNotFound extends Schema.TaggedError<
  InviteNotFound,
  { readonly brand: unique symbol }
>()("InviteNotFound", {}, { httpApiStatus: 404 }) {}

export const Invites = HttpApiGroup.make("invites").add(
  HttpApiEndpoint.get("preview", "/invites/:secret", {
    params: { secret: Schema.String },
    success: InvitePreview,
    error: [InviteNotFound, TooManyRequests, ServiceUnavailable],
  }),
);
