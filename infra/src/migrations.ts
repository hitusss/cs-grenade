import { join } from "node:path";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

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
}).pipe(Effect.withSpan("migrationHashes"));
