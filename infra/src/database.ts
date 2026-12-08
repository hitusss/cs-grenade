import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Neon from "@alchemy.run/neon";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import * as Effect from "effect/Effect";

import { LocalDatabase } from "./database.local.ts";
import { migrationHashes, migrationsDir } from "./migrations.ts";
import { postgresUrl } from "./postgres-url.ts";
import { isLocalRun, isPersistentStage } from "./stage.ts";

/** Fixed when the project is created; changing it means a new project. */
const neonRegion = "aws-eu-central-1";

const Postgres = Effect.gen(function* () {
  if (yield* isLocalRun) {
    // A Stack may fail only with `ConfigError`; unreadable migrations are a broken checkout.
    return yield* LocalDatabase(yield* Effect.orDie(migrationHashes));
  }

  const { stage } = yield* Alchemy.Stack;
  const project = yield* Neon.Project("Database", {
    region: neonRegion,
    pgVersion: 17,
    enableLogicalReplication: true,
    migrations: migrationsDir,
  }).pipe(RemovalPolicy.protect(isPersistentStage(stage)));
  return {
    origin: project.origin,
    devOrigin: project.pooledOrigin,
    // Direct endpoint: Neon's pooler can't carry logical replication.
    replicationUrl: project.origin.pipe(
      Output.map((origin) => postgresUrl(origin, { sslmode: "require" })),
    ),
  };
});

export const Database = Effect.gen(function* () {
  const { origin, devOrigin, replicationUrl } = yield* Postgres;

  const hyperdrive = yield* Cloudflare.Hyperdrive.Connection("Hyperdrive", {
    origin,
    dev: devOrigin,
    caching: { disabled: true },
  });

  return { hyperdrive, replicationUrl };
});
