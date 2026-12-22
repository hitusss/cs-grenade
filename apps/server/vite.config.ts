import { defineConfig } from "vite-plus";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: { globalSetup: ["@cs-grenade/db/pglite-template"] },
});
