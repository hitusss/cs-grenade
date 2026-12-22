import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: [
      "apps/web/src/routeTree.gen.ts",
      "packages/db/migrations/*/snapshot.json",
      "packages/sync/src/zero-schema.gen.ts",
    ],
    sortPackageJson: {},
    sortImports: {
      newlinesBetween: false,
      groups: [
        "type-import",
        ["type-parent", "type-sibling", "type-index", "type-internal", "type-subpath"],
        { newlinesBetween: true },
        "value-builtin",
        "value-external",
        { newlinesBetween: true },
        "workspace",
        { newlinesBetween: true },
        ["value-internal", "value-subpath"],
        ["value-parent", "value-sibling", "value-index"],
        { newlinesBetween: true },
        "side_effect",
        "unknown",
      ],
      internalPattern: ["@/"],
      customGroups: [
        {
          groupName: "workspace",
          elementNamePattern: ["@cs-grenade/**"],
          modifiers: ["value"],
        },
      ],
    },
  },
  lint: {
    ignorePatterns: [],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error", curly: "error" },
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
  },
});
