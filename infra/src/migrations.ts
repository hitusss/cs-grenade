import { join } from "node:path";
import { readDrizzleDirRecords } from "@alchemy.run/sql/Migrations";
import { Config, ConfigProvider, Effect, Record } from "effect";

export const migrationsDir = join(import.meta.dirname, "../../packages/db/migrations");

export const migrationHashes = readDrizzleDirRecords(migrationsDir).pipe(
  Effect.map((records) => Record.fromIterableWith(records, ({ name, hash }) => [name, hash])),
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
