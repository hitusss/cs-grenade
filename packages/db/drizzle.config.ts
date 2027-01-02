import { defineConfig } from "drizzle-kit";

import { migrationsDir } from "./src/migrations-dir.ts";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: migrationsDir,
});
