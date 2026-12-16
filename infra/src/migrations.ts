import { join } from "node:path";
import { Config, ConfigProvider, Effect, FileSystem, Path } from "effect";
import { Digest } from "effect/crypto";

export const migrationsDir = join(import.meta.dirname, "../../packages/db/migrations");

export const migrationHashes = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const digest = yield* Digest.Digest;

  const dirs = (yield* fs.readDirectory(migrationsDir)).sort();
  const hashes = yield* Effect.forEach(
    dirs,
    Effect.fnUntraced(function* (dir) {
      const file = `${dir}/migration.sql`;
      const absolute = path.join(migrationsDir, file);
      if (!(yield* fs.exists(absolute))) return [];
      const hash = yield* digest.digestHex(Digest.sha256, yield* fs.readFile(absolute));
      return [[file, hash] as const];
    }),
  );
  return Object.fromEntries(hashes.flat());
}).pipe(
  Effect.mapError(
    (cause) =>
      new Config.ConfigError(
        new ConfigProvider.SourceError({
          message: `Could not read the migration inputs in ${migrationsDir}`,
          cause,
        }),
      ),
  ),
  Effect.withSpan("migrationHashes"),
);
