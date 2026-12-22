import { assert, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { Digest } from "effect/crypto";

import { migrationHashes, migrationsDir } from "../src/migrations.ts";

const checkFailure = Effect.fnUntraced(function* (
  fs: Partial<FileSystem.FileSystem>,
  { tag, path }: { readonly tag: string; readonly path: string },
) {
  const failure = yield* migrationHashes.pipe(
    Effect.provide([FileSystem.layerNoop(fs), Path.layer, Digest.layerWebCrypto]),
    Effect.flip,
  );

  assert.nestedInclude(failure.cause, {
    _tag: "SourceError",
    "cause._tag": tag,
    "cause.path": path,
  });
  assert.include(failure.message, path);
  assert.include(failure.message, "NotFound");
});

const directory = { readDirectory: () => Effect.succeed(["001"]) };
const file = `${migrationsDir}/001/migration.sql`;

it.effect("identifies a migration directory that cannot be listed", () =>
  checkFailure({}, { tag: "MigrationDirectoryListingFailed", path: migrationsDir }),
);

it.effect("distinguishes a failed migration check from an absent file", () =>
  checkFailure(
    { ...directory, exists: (path) => Effect.as(FileSystem.makeNoop({}).access(path), true) },
    { tag: "MigrationFileCheckFailed", path: file },
  ),
);

it.effect("identifies a migration that disappeared after the file check", () =>
  checkFailure(
    { ...directory, exists: () => Effect.succeed(true) },
    { tag: "MigrationFileReadFailed", path: file },
  ),
);
