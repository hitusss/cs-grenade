import { Effect, FileSystem, Path } from "effect";
import { Digest } from "effect/crypto";
import { expect, test } from "vite-plus/test";

import { migrationHashes, migrationsDir } from "../src/migrations.ts";

const checkFailure = async (fs: Partial<FileSystem.FileSystem>, tag: string, path: string) => {
  const failure = await migrationHashes.pipe(
    Effect.provide([FileSystem.layerNoop(fs), Path.layer, Digest.layerWebCrypto]),
    Effect.flip,
    Effect.runPromise,
  );
  expect(failure.cause).toMatchObject({ _tag: "SourceError", cause: { _tag: tag, path } });
  expect(failure.message).toContain(path);
  expect(failure.message).toContain("NotFound");
};

const directory = { readDirectory: () => Effect.succeed(["001"]) };
const file = `${migrationsDir}/001/migration.sql`;

test("identifies a migration directory that cannot be listed", () =>
  checkFailure({}, "MigrationDirectoryListingFailed", migrationsDir));

test("distinguishes a failed migration check from an absent file", () =>
  checkFailure(
    { ...directory, exists: (path) => Effect.as(FileSystem.makeNoop({}).access(path), true) },
    "MigrationFileCheckFailed",
    file,
  ));

test("identifies a migration that disappeared after the file check", () =>
  checkFailure(
    { ...directory, exists: () => Effect.succeed(true) },
    "MigrationFileReadFailed",
    file,
  ));
