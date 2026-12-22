import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api";

export const inviteIdBytes = 16;
const inviteIdMinLength = Math.ceil((inviteIdBytes * 8) / 6);

export const InviteId = Schema.String.pipe(
  Schema.check(Schema.isPattern(new RegExp(`^[A-Za-z0-9_-]{${inviteIdMinLength},64}$`))),
  Schema.brand("InviteId"),
);
export type InviteId = typeof InviteId.Type;

export const inviteLifetimes = ["30m", "1h", "6h", "12h", "1d", "7d", "never"] as const;
export const InviteLifetime = Schema.Literals(inviteLifetimes);
export type InviteLifetime = typeof InviteLifetime.Type;

const lifetimeMillis: globalThis.Record<InviteLifetime, number | null> = {
  "30m": 30 * 60_000,
  "1h": 60 * 60_000,
  "6h": 6 * 60 * 60_000,
  "12h": 12 * 60 * 60_000,
  "1d": 24 * 60 * 60_000,
  "7d": 7 * 24 * 60 * 60_000,
  never: null,
};

export const inviteExpiresAt = (lifetime: InviteLifetime, now: number): number | null => {
  const millis = lifetimeMillis[lifetime];

  return millis === null ? null : now + millis;
};

export const InvitePreview = Schema.Struct({
  expiresAt: Schema.NullOr(Schema.DateTimeUtcFromMillis),
});
export interface InvitePreview extends Schema.Schema.Type<typeof InvitePreview> {}

export class InviteNotFound extends Schema.TaggedError<
  InviteNotFound,
  { readonly brand: unique symbol }
>()("InviteNotFound", {}, { httpApiStatus: 404 }) {}

export const Invites = HttpApiGroup.make("invites").add(
  HttpApiEndpoint.get("preview", "/invites/:inviteId", {
    params: { inviteId: Schema.String },
    success: InvitePreview,
    error: [InviteNotFound, HttpApiError.ServiceUnavailableNoContent],
  }),
);
