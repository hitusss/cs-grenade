import type { Pool } from "pg";
import type { Database } from "./database.ts";

import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle as drizzleOnPGlite } from "drizzle-orm/pglite";
import { Data, Duration, Effect, Schedule } from "effect";
import { SecureRandom } from "effect/crypto";
import { beforeAll, expect } from "vite-plus/test";

import { migrationsDir } from "./migrations-dir.ts";
import { pgliteTemplateVariable } from "./pglite-template.ts";
import { postgresImage } from "./postgres-version.ts";
import { relations } from "./relations.ts";

class PGliteTemplateMissing extends Data.TaggedError("PGliteTemplateMissing") {
  override get message() {
    return `Test database setup failed because ${pgliteTemplateVariable} isn't set. Add "@cs-grenade/db/pglite-template" to this package's Vitest globalSetup.`;
  }
}

export const migratedPGlite = () => {
  const template = process.env[pgliteTemplateVariable];
  if (template === undefined) {
    throw new PGliteTemplateMissing();
  }

  return new PGlite({ loadDataDir: new Blob([readFileSync(template)]) });
};

export const databaseOnPGlite = (client: PGlite): Database["Service"] =>
  // Drizzle builds both drivers on PgAsyncDatabase, so they differ only in raw results such as `rowCount`:
  // drizzle-orm/node-postgres/driver.d.ts and drizzle-orm/pglite/driver.d.ts
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  drizzleOnPGlite({ client, relations }) as unknown as Database["Service"];

const startupDeadline = Duration.seconds(15);

class PostgresStartupTimedOut extends Data.TaggedError("PostgresStartupTimedOut")<{
  readonly port: number;
}> {
  override get message() {
    return `Test Postgres on port ${this.port} didn't answer the readiness query within ${Duration.toSeconds(startupDeadline)} seconds. Check Docker and the Postgres container logs.`;
  }
}

class TestPostgresPortUnassigned extends Data.TaggedError("TestPostgresPortUnassigned") {
  override get message() {
    return "The OS didn't assign a TCP port for test Postgres. Check local port availability and rerun the suite.";
  }
}

const exec = promisify(execFile);

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address !== null
          ? resolve(address.port)
          : reject(new TestPostgresPortUnassigned()),
      );
    });
  });

const connect = (port: number, password: string) =>
  drizzle({
    connection: { host: "127.0.0.1", port, user: "postgres", database: "postgres", password },
    relations,
  });

export const postgresForSuite = () => {
  let database: ReturnType<typeof connect>;

  beforeAll(async () => {
    const container = `cs-grenade-test-${SecureRandom.uuidV4Unsafe()}`;
    const password = SecureRandom.uuidV4Unsafe();
    const port = await freePort();

    // A bridged container adds a network interface, and Chromium then fails requests that wait for a connection
    // with ERR_NETWORK_CHANGED, which breaks browser tests running at the same time.
    // https://chromium.googlesource.com/chromium/src/+/refs/tags/161.0.8219.4/net/socket/transport_client_socket_pool.cc
    await exec("docker", [
      "run",
      "--rm",
      "-d",
      "--name",
      container,
      "--network",
      "host",
      "-e",
      `POSTGRES_PASSWORD=${password}`,
      postgresImage,
      "-c",
      `port=${port}`,
      "-c",
      "listen_addresses=127.0.0.1",
    ]);

    const release = async () => {
      try {
        await database?.$client.end();
      } finally {
        await exec("docker", ["rm", "-f", container]);
      }
    };

    try {
      database = connect(port, password);

      await Effect.runPromise(
        Effect.tryPromise(() => database.$client.query("select 1")).pipe(
          Effect.retry(Schedule.spaced("100 millis")),
          Effect.timeoutOrElse({
            duration: startupDeadline,
            orElse: () => new PostgresStartupTimedOut({ port }),
          }),
        ),
      );

      await migrate(database, { migrationsFolder: migrationsDir });

      return release;
    } catch (error) {
      await release();
      throw error;
    }
  }, 120_000);

  return () => database;
};

export const waitForBlockedTransactions = async (pool: Pool, count: number) => {
  const countBlocked = async () => {
    const { rowCount } = await pool.query(
      "select pid from pg_stat_activity where wait_event_type = 'Lock'",
    );

    return rowCount;
  };

  await expect.poll(countBlocked, { timeout: 3000 }).toBe(count);
};
