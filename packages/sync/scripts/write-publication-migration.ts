import { Array, Effect, FileSystem, Option, Order, Path, pipe, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { publicationMigrationName } from "./publication-sql.ts";

class MigrationGenerationFailed extends Schema.TaggedError<
  MigrationGenerationFailed,
  { readonly brand: unique symbol }
>()("MigrationGenerationFailed", { exitCode: Schema.Int }) {
  override get message() {
    return `drizzle-kit generate exited with code ${this.exitCode}. Inspect the drizzle-kit output before regenerating the publication.`;
  }
}

class UnexpectedMigrations extends Schema.TaggedError<
  UnexpectedMigrations,
  { readonly brand: unique symbol }
>()("UnexpectedMigrations", { created: Schema.Array(Schema.String) }) {
  override get message() {
    return `Expected drizzle-kit to create one migration, found: ${Array.join(this.created, ", ") || "none"}. Inspect packages/db/migrations before regenerating the publication.`;
  }
}

export const writePublicationMigration = Effect.fn("writePublicationMigration")(function* (
  sql: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const scriptPath = yield* path.fromFileUrl(new URL(import.meta.url));
  const dbDir = path.resolve(path.dirname(scriptPath), "../../db");
  const migrationsDir = path.join(dbDir, "migrations");
  const migrationFile = (dir: string) => path.join(migrationsDir, dir, "migration.sql");
  const publicationMigrations = Effect.gen(function* () {
    const directories = yield* fs.readDirectory(migrationsDir);

    return pipe(
      directories,
      Array.filter((dir) => dir.endsWith(`_${publicationMigrationName}`)),
      Array.sort(Order.String),
    );
  });

  const existing = yield* publicationMigrations;
  const latestMigration = Array.last(existing);
  if (Option.isSome(latestMigration)) {
    const latest = latestMigration.value;
    const previous = yield* fs.readFileString(migrationFile(latest));
    if (previous === sql) {
      return yield* Effect.log(`Zero publication is up to date (${latest})`);
    }
  }

  const exitCode = yield* spawner.exitCode(
    ChildProcess.make(
      path.join(dbDir, "node_modules/.bin/drizzle-kit"),
      ["generate", "--custom", `--name=${publicationMigrationName}`],
      { cwd: dbDir, stdout: "inherit", stderr: "inherit" },
    ),
  );
  if (exitCode !== ChildProcessSpawner.ExitCode(0)) {
    return yield* new MigrationGenerationFailed({ exitCode });
  }

  const migrations = yield* publicationMigrations;
  const created = Array.difference(migrations, existing);
  if (!Array.isArrayNonEmpty(created) || created.length > 1) {
    return yield* new UnexpectedMigrations({ created });
  }

  const [migration] = created;
  yield* fs.writeFileString(migrationFile(migration), sql);
  yield* Effect.log(`Wrote Zero publication migration ${migration}`);
});
