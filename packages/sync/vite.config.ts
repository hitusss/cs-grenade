import { defineConfig } from "vite-plus";

export default defineConfig({
  test: { globalSetup: ["@cs-grenade/db/pglite-template"] },
});
