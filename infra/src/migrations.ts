import { join } from "node:path";
import { Array, Config, ConfigProvider, Data, Effect, FileSystem, Order, Path } from "effect";
import { Digest } from "effect/crypto";

export const migrationsDir = join(import.meta.dirname, "../../packages/db/migrations");

interface MigrationInput {
  readonly path: string;
  readonly cause: Effect.Error<ReturnType<FileSystem.FileSystem["readFile"]>>;
}

type MigrationFailure = Data.TaggedEnum<{
  MigrationDirectoryListingFailed: MigrationInput;
  MigrationFileCheckFailed: MigrationInput;
  MigrationFileReadFailed: MigrationInput;
}>;
const MigrationFailure = Data.taggedEnum<MigrationFailure>();

const migrationConfigError = (cause: MigrationFailure, message: string) =>
  Effect.fail(new Config.ConfigError(new ConfigProvider.SourceError({ message, cause })));

export const migrationHashes = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const digest = yield* Digest.Digest;

  const entries = yield* fs
    .readDirectory(migrationsDir)
    .pipe(
      Effect.mapError((cause) =>
        MigrationFailure.MigrationDirectoryListingFailed({ path: migrationsDir, cause }),
      ),
    );
  const directories = Array.sort(entries, Order.String);
  const candidates = Array.map(directories, (dir) => `${dir}/migration.sql`);
  const files = yield* Effect.filter(candidates, (file) => {
    const input = path.join(migrationsDir, file);
    return fs
      .exists(input)
      .pipe(
        Effect.mapError((cause) =>
          MigrationFailure.MigrationFileCheckFailed({ path: input, cause }),
        ),
      );
  });

  const hashes = yield* Effect.forEach(
    files,
    Effect.fnUntraced(function* (file) {
      const input = path.join(migrationsDir, file);
      const contents = yield* fs
        .readFile(input)
        .pipe(
          Effect.mapError((cause) =>
            MigrationFailure.MigrationFileReadFailed({ path: input, cause }),
          ),
        );
      const hash = yield* digest.digestHex(Digest.sha256, contents);

      return [file, hash] as const;
    }),
  );

  return Object.fromEntries(hashes);
}).pipe(
  Effect.catchTags({
    MigrationDirectoryListingFailed: (error) =>
      migrationConfigError(
        error,
        `Could not list migrations in ${error.path}: ${error.cause.message}. Check that the directory exists and is readable.`,
      ),
    MigrationFileCheckFailed: (error) =>
      migrationConfigError(
        error,
        `Could not check for a migration at ${error.path}: ${error.cause.message}. Check access to the parent directory.`,
      ),
    MigrationFileReadFailed: (error) =>
      migrationConfigError(
        error,
        `Could not read the migration at ${error.path}: ${error.cause.message}. Check that the file exists and is readable.`,
      ),
  }),
  Effect.withSpan("migrationHashes"),
);
