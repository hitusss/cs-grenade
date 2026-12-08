import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";

import { schema } from "../src/zero-schema.gen.ts";
import { publicationMigration, publicationMigrationName } from "./publication-sql.ts";

class GeneratePublicationError extends Schema.TaggedError<
  GeneratePublicationError,
  { readonly brand: unique symbol }
>()("GeneratePublicationError", { message: Schema.String }) {}

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const dbDir = path.resolve(
    path.dirname(yield* path.fromFileUrl(new URL(import.meta.url))),
    "../../db",
  );
  const migrationsDir = path.join(dbDir, "migrations");
  const migrationFile = (dir: string) => path.join(migrationsDir, dir, "migration.sql");
  const publicationMigrations = fs
    .readDirectory(migrationsDir)
    .pipe(
      Effect.map((dirs) =>
        dirs.filter((dir) => dir.endsWith(`_${publicationMigrationName}`)).sort(),
      ),
    );

  const sql = yield* Effect.fromOption(publicationMigration(schema)).pipe(
    Effect.mapError(
      () => new GeneratePublicationError({ message: "The Zero schema has no tables to publish" }),
    ),
  );
  const existing = yield* publicationMigrations;
  const latest = existing.at(-1);
  if (latest !== undefined && (yield* fs.readFileString(migrationFile(latest))) === sql) {
    return yield* Effect.log(`Zero publication is up to date (${latest})`);
  }

  const exitCode = yield* spawner.exitCode(
    ChildProcess.make(
      path.join(dbDir, "node_modules/.bin/drizzle-kit"),
      ["generate", "--custom", `--name=${publicationMigrationName}`],
      { cwd: dbDir, stdout: "inherit", stderr: "inherit" },
    ),
  );
  if (exitCode !== ChildProcessSpawner.ExitCode(0)) {
    return yield* new GeneratePublicationError({
      message: `drizzle-kit generate exited with code ${exitCode}`,
    });
  }

  const created = (yield* publicationMigrations).filter((dir) => !existing.includes(dir));
  const [migration] = created;
  if (migration === undefined || created.length > 1) {
    return yield* new GeneratePublicationError({
      message: `Expected drizzle-kit to create one migration, found: ${created.join(", ") || "none"}`,
    });
  }
  yield* fs.writeFileString(migrationFile(migration), sql);
  yield* Effect.log(`Wrote Zero publication migration ${migration}`);
});

NodeRuntime.runMain(program.pipe(Effect.provide(NodeServices.layer)));
