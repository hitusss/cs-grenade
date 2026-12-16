import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Effect, Schedule } from "effect";
import { beforeAll } from "vite-plus/test";

import { relations } from "./relations.ts";

const exec = promisify(execFile);
const connect = (port: number, password: string) =>
  drizzle({
    connection: { host: "127.0.0.1", port, user: "postgres", database: "postgres", password },
    relations,
  });

export function postgresForSuite() {
  let database: ReturnType<typeof connect>;
  beforeAll(async () => {
    const container = `cs-grenade-test-${randomUUID()}`;
    const password = randomUUID();
    await exec("docker", [
      "run",
      "--rm",
      "-d",
      "--name",
      container,
      "-p",
      "127.0.0.1::5432",
      "-e",
      `POSTGRES_PASSWORD=${password}`,
      "postgres:17-alpine",
    ]);
    const release = async () => {
      try {
        await database?.$client.end();
      } finally {
        await exec("docker", ["rm", "-f", container]);
      }
    };
    try {
      const { stdout } = await exec("docker", ["port", container, "5432/tcp"]);
      database = connect(Number(stdout.trim().split(":").at(-1)), password);
      await Effect.runPromise(
        Effect.tryPromise(() => database.$client.query("select 1")).pipe(
          Effect.retry(Schedule.spaced("100 millis")),
          Effect.timeout("15 seconds"),
        ),
      );
      await migrate(database, { migrationsFolder: resolve(import.meta.dirname, "../migrations") });
      return release;
    } catch (error) {
      await release();
      throw error;
    }
  }, 120000);
  return () => database;
}
