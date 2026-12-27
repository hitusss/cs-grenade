import { createHmac } from "node:crypto";
import { PgClient } from "@effect/sql-pg";
import { State } from "alchemy/State";
import { DateTime, Effect, Redacted, Schema } from "effect";

const DatabaseMigration = Schema.Struct({
  output: Schema.Struct({
    host: Schema.String,
    port: Schema.Int,
    database: Schema.String,
    user: Schema.String,
    password: Schema.Redacted(Schema.String),
  }),
});

const RandomSecret = Schema.Struct({
  attr: Schema.Struct({ text: Schema.Redacted(Schema.String) }),
});

const token = "stack-test-session-token";

const storeSession = Effect.gen(function* () {
  const sql = yield* PgClient.PgClient;
  yield* sql`insert into "user" (id, name, email) values ('stack-test', 'Stack Test', 'stack@test')`;

  const now = yield* DateTime.nowAsDate;
  yield* sql`insert into session (id, token, user_id, expires_at)
    values ('stack-test', ${token}, 'stack-test', ${now}::timestamptz + interval '1 hour')`;
});

export const signInToStack = Effect.fn("StackTest.signIn")(function* (stage: string) {
  const store = yield* Effect.flatten(State);
  const stored = (fqn: string) => store.get({ stack: "CSGrenade", stage, fqn });

  const migration = yield* stored("MigrateLocalPostgres");
  const { output } = yield* Schema.decodeUnknownEffect(DatabaseMigration)(migration);
  const { user, ...origin } = output;
  yield* Effect.provide(storeSession, PgClient.layer({ ...origin, username: user }));

  const random = yield* stored("BetterAuthSecret");
  const { attr } = yield* Schema.decodeUnknownEffect(RandomSecret)(random);
  const signature = createHmac("sha256", Redacted.value(attr.text)).update(token).digest("base64");

  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
});
