import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect, Schema } from "effect";

import { schema } from "../src/zero-schema.gen.ts";
import { publicationMigration } from "./publication-sql.ts";
import { writePublicationMigration } from "./write-publication-migration.ts";

class NoPublicationTables extends Schema.TaggedError<
  NoPublicationTables,
  { readonly brand: unique symbol }
>()("NoPublicationTables", {}) {
  override get message() {
    return "The Zero schema has no tables to publish. Select tables in drizzle-zero.config.ts and regenerate the schema.";
  }
}

const program = Effect.gen(function* () {
  const sql = yield* Effect.mapError(
    Effect.fromOption(publicationMigration(schema)),
    () => new NoPublicationTables(),
  );
  yield* writePublicationMigration(sql);
});

NodeRuntime.runMain(Effect.provide(program, NodeServices.layer));
