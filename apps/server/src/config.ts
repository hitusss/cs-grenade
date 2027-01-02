import type { Redacted } from "effect";

import { Config, ConfigProvider, Context, Layer, Schema, Struct } from "effect";

import { Database } from "@cs-grenade/db";

const auth = Schema.Struct({
  BETTER_AUTH_SECRET: Schema.Redacted(Schema.String),
  OWNER_SETUP_TOKEN: Schema.Redacted(Schema.String),
  DISCORD_CLIENT_ID: Schema.String,
  DISCORD_CLIENT_SECRET: Schema.Redacted(Schema.String),
});

const apiKey = "ZERO_API_KEY";
const appOrigin = "APP_ORIGIN";
const keys = [...Struct.keys(auth.fields), apiKey, appOrigin] as const;

export const authConfig = Config.schema(auth);
export type ConfigBindings = globalThis.Record<(typeof keys)[number], string>;

export const requestConfig = (env: ConfigBindings, databaseUrl: string) =>
  ConfigProvider.fromUnknown({ ...Struct.pick(env, keys), [Database.urlKey]: databaseUrl });

export class ZeroApiKey extends Context.Service<ZeroApiKey, Redacted.Redacted<string>>()(
  "@cs-grenade/server/config/ZeroApiKey",
) {
  static readonly layer = Layer.effect(ZeroApiKey, Config.Redacted(apiKey));
}

export class AppOrigin extends Context.Service<AppOrigin, URL>()(
  "@cs-grenade/server/config/AppOrigin",
) {
  static readonly layer = Layer.effect(AppOrigin, Config.schema(Schema.URLFromString, appOrigin));
}
