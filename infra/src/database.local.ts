import type { PostgresOrigin } from "@alchemy.run/neon";

import * as Docker from "@alchemy.run/docker";
import {
  normalizeMigrationsInput,
  runMigrations,
  withPgExecutor,
} from "@alchemy.run/sql/Migrations";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { migrationsDir } from "./migrations.ts";
import { postgresUrl } from "./postgres-url.ts";

const database = "cs_grenade";
const user = "cs_grenade";

const MigrateLocalPostgres = Alchemy.Action(
  "MigrateLocalPostgres",
  (input: { origin: PostgresOrigin; containerId: string; migrations: Record<string, string> }) =>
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
          // The container reports started before Postgres accepts connections.
          { retryConnect: { while: () => true, times: 30, interval: "1 second" } },
        ),
    }).pipe(Effect.as(input.origin)),
);

export const LocalDatabase = Effect.fn("LocalDatabase")(function* (
  migrations: Record<string, string>,
) {
  const data = yield* Docker.Volume("PostgresData");
  const password = yield* Alchemy.makeRandom("PostgresPassword");
  const postgres = yield* Docker.Container("Postgres", {
    image: "postgres:17-alpine",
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

  const origin = Output.all(postgres.ports, password).pipe(
    Output.map(([ports, password]): PostgresOrigin => {
      const port = ports["5432/tcp"];
      if (port === undefined) throw new Error("Docker did not publish the Postgres port");
      return { scheme: "postgres", host: "127.0.0.1", port, database, user, password };
    }),
  );

  const migrated = yield* MigrateLocalPostgres({
    origin,
    containerId: postgres.id,
    migrations,
  });
  return {
    origin: migrated,
    devOrigin: migrated.pipe(Output.map((origin) => ({ ...origin, sslmode: "disable" as const }))),
    replicationUrl: migrated.pipe(Output.map((origin) => postgresUrl(origin))),
  };
});
