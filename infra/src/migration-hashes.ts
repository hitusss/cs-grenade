import { readDrizzleDirRecords } from "@alchemy.run/sql/Migrations";
import { Config, ConfigProvider, Effect, Record } from "effect";

import { migrationsDir } from "@cs-grenade/db/migrations-dir";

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
