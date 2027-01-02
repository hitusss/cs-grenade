import type { NeonRegion } from "./region.ts";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Neon from "@alchemy.run/neon";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import { Effect, Option } from "effect";

import { migrationsDir } from "@cs-grenade/db/migrations-dir";
import { postgresVersion } from "@cs-grenade/db/postgres-version";

import { LocalDatabase } from "./database.local.ts";
import { migrationHashes } from "./migration-hashes.ts";
import { postgresUrlOf } from "./postgres-url.ts";
import { isPersistentStage } from "./stage.ts";

const HostedDatabase = Effect.fn("HostedDatabase")(function* (region: NeonRegion) {
  const { stage } = yield* Alchemy.Stack;
  const project = yield* Neon.Project("Database", {
    region,
    pgVersion: postgresVersion,
    enableLogicalReplication: true,
    migrations: migrationsDir,
  }).pipe(RemovalPolicy.protect(isPersistentStage(stage)));

  return {
    origin: project.origin,
    developmentOrigin: project.pooledOrigin,
    // Neon's pooler can't carry logical replication, so this is the direct endpoint.
    // https://neon.com/docs/connect/connection-pooling
    replicationUrl: Output.map(project.origin, (origin) =>
      postgresUrlOf(origin, { sslmode: "require" }),
    ),
  };
});

const Postgres = Effect.fn("Postgres")(function* (region: Option.Option<NeonRegion>) {
  if (Option.isSome(region)) {
    return yield* HostedDatabase(region.value);
  } else {
    const hashes = yield* migrationHashes;

    return yield* LocalDatabase(hashes);
  }
});

export const Database = Effect.fn("Database")(function* (props: {
  readonly region: Option.Option<NeonRegion>;
}) {
  const { origin, developmentOrigin, replicationUrl } = yield* Postgres(props.region);

  const hyperdrive = yield* Cloudflare.Hyperdrive.Connection("Hyperdrive", {
    origin,
    dev: developmentOrigin,
    caching: { disabled: true },
  });

  return { hyperdrive, replicationUrl };
});
