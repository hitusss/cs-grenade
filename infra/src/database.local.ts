import type { PostgresOrigin } from "@alchemy.run/neon";

import * as Docker from "@alchemy.run/docker";
import {
  normalizeMigrationsInput,
  runMigrations,
  withPgExecutor,
} from "@alchemy.run/sql/Migrations";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import { Data, Effect, Redacted } from "effect";

import { migrationsDir } from "@cs-grenade/db/migrations-dir";
import { postgresImage } from "@cs-grenade/db/postgres-version";

import { postgresUrlOf } from "./postgres-url.ts";

const database = "cs_grenade";
const user = "cs_grenade";

class PostgresPortNotPublished extends Data.TaggedError("PostgresPortNotPublished")<{
  readonly port: number;
}> {
  override get message() {
    return `Docker didn't publish the Postgres port. Inspect the container's TCP mapping for port ${this.port}.`;
  }
}

const MigrateLocalPostgres = Alchemy.Action(
  "MigrateLocalPostgres",
  (input: {
    readonly origin: PostgresOrigin;
    readonly containerId: string;
    readonly migrations: globalThis.Record<string, string>;
  }) =>
    runMigrations({
      input: normalizeMigrationsInput(migrationsDir),
      stamped: {},
      withExecutor: (apply) =>
        withPgExecutor(
          {
            host: input.origin.host,
            port: input.origin.port,
            database: input.origin.database,
            user: input.origin.user,
            password: Redacted.value(input.origin.password),
          },
          apply,
          // Alchemy waits for the container to run, not for its health check:
          // @alchemy.run/docker/src/Container.ts
          { retryConnect: { while: () => true, times: 30, interval: "1 second" } },
        ),
    }).pipe(Effect.as(input.origin)),
);

export const LocalDatabase = Effect.fn("LocalDatabase")(function* (
  migrationHashes: globalThis.Record<string, string>,
) {
  const data = yield* Docker.Volume("PostgresData");
  const password = yield* Alchemy.makeRandom("PostgresPassword");
  const postgres = yield* Docker.Container("Postgres", {
    image: postgresImage,
    command: ["postgres", "-c", "wal_level=logical", "-c", "max_slot_wal_keep_size=1GB"],
    environment: { POSTGRES_DB: database, POSTGRES_USER: user, POSTGRES_PASSWORD: password },
    ports: [{ external: "127.0.0.1:", internal: 5432 }],
    volumes: [{ hostPath: data.name, containerPath: "/var/lib/postgresql/data" }],
    healthcheck: {
      cmd: ["CMD", "pg_isready", "-U", user, "-d", database],
      interval: "1 second",
      timeout: "1 second",
      retries: 30,
    },
    restart: "unless-stopped",
    start: true,
  });

  const origin = Output.map(
    Output.all(postgres.ports, password),
    ([ports, password]): PostgresOrigin => {
      const port = ports["5432/tcp"];
      if (port === undefined) {
        throw new PostgresPortNotPublished({ port: 5432 });
      }

      return { scheme: "postgres", host: "127.0.0.1", port, database, user, password };
    },
  );

  const migrated = yield* MigrateLocalPostgres({
    origin,
    containerId: postgres.id,
    migrations: migrationHashes,
  });

  return {
    origin: migrated,
    developmentOrigin: Output.map(migrated, (origin) => ({
      ...origin,
      sslmode: "disable" as const,
    })),
    replicationUrl: Output.map(migrated, (origin) => postgresUrlOf(origin)),
  };
});
