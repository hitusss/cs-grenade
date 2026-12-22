import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Neon from "@alchemy.run/neon";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import { Effect } from "effect";

import { LocalDatabase } from "./database.local.ts";
import { migrationHashes, migrationsDir } from "./migrations.ts";
import { postgresUrl } from "./postgres-url.ts";
import { isLocalRun, isPersistentStage } from "./stage.ts";

/** Fixed when the project is created; changing it means a new project. */
const neonRegion = "aws-eu-central-1";

const HostedDatabase = Effect.gen(function* () {
  const { stage } = yield* Alchemy.Stack;
  const project = yield* Neon.Project("Database", {
    region: neonRegion,
    pgVersion: 17,
    enableLogicalReplication: true,
    migrations: migrationsDir,
  }).pipe(RemovalPolicy.protect(isPersistentStage(stage)));

  return {
    origin: project.origin,
    developmentOrigin: project.pooledOrigin,
    // Direct endpoint: Neon's pooler can't carry logical replication.
    replicationUrl: Output.map(project.origin, (origin) =>
      postgresUrl(origin, { sslmode: "require" }),
    ),
  };
});

const Postgres = Effect.gen(function* () {
  const local = yield* isLocalRun;

  if (local) {
    const hashes = yield* migrationHashes;

    return yield* LocalDatabase(hashes);
  } else {
    return yield* HostedDatabase;
  }
});

export const Database = Effect.gen(function* () {
  const { origin, developmentOrigin, replicationUrl } = yield* Postgres;

  const hyperdrive = yield* Cloudflare.Hyperdrive.Connection("Hyperdrive", {
    origin,
    dev: developmentOrigin,
    caching: { disabled: true },
  });

  return { hyperdrive, replicationUrl };
});
