import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { Database } from "@cs-grenade/db";

const auth = Schema.Struct({
  BETTER_AUTH_URL: Schema.URLFromString,
  BETTER_AUTH_SECRET: Schema.Redacted(Schema.String),
  OWNER_SETUP_TOKEN: Schema.Redacted(Schema.String),
  DISCORD_CLIENT_ID: Schema.String,
  DISCORD_CLIENT_SECRET: Schema.Redacted(Schema.String),
});
const apiKey = "ZERO_API_KEY";
const keys = [...Struct.keys(auth.fields), apiKey] as const;

export const authConfig = Config.schema(auth);
export const zeroApiKey = Config.Redacted(apiKey);
export type ConfigBindings = Record<(typeof keys)[number], string>;

export const requestConfig = (env: ConfigBindings, databaseUrl: string) =>
  ConfigProvider.fromUnknown({ ...Struct.pick(env, keys), [Database.urlKey]: databaseUrl });
