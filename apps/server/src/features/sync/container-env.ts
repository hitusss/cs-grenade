import { createHash } from "node:crypto";
import { Config, Effect, Redacted, Schema, Struct } from "effect";

import { zeroPublication } from "@cs-grenade/sync/publication";

import { zeroTelemetryEnv } from "./zero-telemetry.ts";

const authRecheckSeconds = 30;

const containerSettings = Schema.Struct({
  ZERO_UPSTREAM_DB: Schema.Redacted(Schema.String),
  ZERO_ADMIN_PASSWORD: Schema.Redacted(Schema.String),
  ZERO_API_KEY: Schema.Redacted(Schema.String),
  ZERO_QUERY_URL: Schema.URLFromString,
  ZERO_MUTATE_URL: Schema.URLFromString,
});

export const containerKeys = Struct.keys(containerSettings.fields);

const containerConfig = Config.schema(containerSettings);

export const containerEnv = Effect.gen(function* () {
  const config = yield* containerConfig;
  const telemetryEnv = yield* zeroTelemetryEnv;

  return {
    ...telemetryEnv,
    ZERO_UPSTREAM_DB: Redacted.value(config.ZERO_UPSTREAM_DB),
    ZERO_ADMIN_PASSWORD: Redacted.value(config.ZERO_ADMIN_PASSWORD),
    ZERO_QUERY_URL: config.ZERO_QUERY_URL.href,
    ZERO_MUTATE_URL: config.ZERO_MUTATE_URL.href,
    ZERO_QUERY_API_KEY: Redacted.value(config.ZERO_API_KEY),
    ZERO_MUTATE_API_KEY: Redacted.value(config.ZERO_API_KEY),
    ZERO_QUERY_FORWARD_COOKIES: "true",
    ZERO_MUTATE_FORWARD_COOKIES: "true",
    ZERO_AUTH_REQUIRE_SERVER_USER_ID: "true",
    ZERO_AUTH_RETRANSFORM_INTERVAL_SECONDS: globalThis.String(authRecheckSeconds),
    ZERO_AUTH_REVALIDATE_INTERVAL_SECONDS: globalThis.String(authRecheckSeconds),
    ZERO_ALLOW_LEGACY_QUERIES: "false",
    ZERO_ENABLE_CRUD_MUTATIONS: "false",
    ZERO_APP_ID: "zero",
    ZERO_APP_PUBLICATIONS: zeroPublication,
    // A container starts with a fresh disk, so zero-cache rebuilds its replica each time.
    // https://developers.cloudflare.com/containers/concepts/architecture/
    ZERO_REPLICA_FILE: "/tmp/zero.db",
    // Zero waits 20 seconds by default for the previous container to reclaim its slot:
    // @rocicorp/zero/out/zero-cache/src/config/zero-config.js
    ZERO_UPSTREAM_PG_RESUME_ORPHANED_SLOT_GRACE_PERIOD_MS: "0",
    ZERO_NUM_SYNC_WORKERS: "1",
    // This is Zero's usage reporting to Rocicorp, not our Axiom export.
    // https://zero.rocicorp.dev/docs/zero-cache-config#enable-telemetry
    ZERO_ENABLE_TELEMETRY: "false",
  };
});

type ContainerEnv = Effect.Success<typeof containerEnv>;

export const settingsHashOf = (env: ContainerEnv) =>
  createHash("sha256").update(JSON.stringify(env)).digest("hex");
