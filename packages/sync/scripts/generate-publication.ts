import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Data, Effect, Option } from "effect";

import { schema } from "../src/zero-schema.gen.ts";
import { publicationMigration } from "./publication-sql.ts";
import { writePublicationMigration } from "./write-publication-migration.ts";

class NoPublicationTables extends Data.TaggedError("NoPublicationTables") {
  override get message() {
    return "The Zero schema has no tables to publish. Select tables in drizzle-zero.config.ts and regenerate the schema.";
  }
}

const program = Effect.gen(function* () {
  const sql = publicationMigration(schema);
  if (Option.isNone(sql)) {
    return yield* new NoPublicationTables();
  }

  yield* writePublicationMigration(sql.value);
});

NodeRuntime.runMain(Effect.provide(program, NodeServices.layer));
