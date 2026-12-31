import { join } from "node:path";
import { readDrizzleDirRecords } from "@alchemy.run/sql/Migrations";
import { Array, Config, ConfigProvider, Effect, pipe, Record } from "effect";

export const migrationsDir = join(import.meta.dirname, "../../packages/db/migrations");

export const migrationHashes = readDrizzleDirRecords(migrationsDir).pipe(
  Effect.map((records) =>
    pipe(
      records,
      Array.map(({ name, hash }) => [name, hash] as const),
      Record.fromEntries,
    ),
  ),
  Effect.mapError(
    (cause) =>
      new Config.ConfigError(
        new ConfigProvider.SourceError({
          message: `Could not read the migrations: ${cause.message}. Check that the directory exists and its files are readable.`,
          cause,
        }),
      ),
  ),
  Effect.withSpan("migrationHashes"),
);
