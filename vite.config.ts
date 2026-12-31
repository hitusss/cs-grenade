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
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "cs-grenade", specifier: "./tools/oxlint-plugin/src/index.ts" },
    ],
    rules: { "vite-plus/prefer-vite-plus-imports": "error", curly: "error" },
    overrides: [
      {
        files: ["**/*.ts", "**/*.tsx"],
        excludeFiles: ["**/*.gen.ts", "packages/db/migrations/**"],
        rules: {
          "cs-grenade/blank-line-before-return": "error",
          "cs-grenade/no-ambient-time-or-randomness": "error",
          "cs-grenade/no-inline-yield": "error",
          "cs-grenade/no-nested-ternary": "error",
          "cs-grenade/no-switch": "error",
          "cs-grenade/qualify-native-globals": "error",
          "cs-grenade/tagged-error-carries-data": "error",
        },
      },
      {
        files: [
          "infra/**/*.ts",
          "packages/*/scripts/**/*.ts",
          "packages/db/src/testing.ts",
          "**/tests/**/*.ts",
          "**/tests/**/*.tsx",
        ],
        rules: {
          "cs-grenade/tagged-error-carries-data": ["error", { printedByRunner: true }],
        },
      },
      {
        files: ["**/*.ts", "**/*.tsx"],
        excludeFiles: [
          "**/*.gen.ts",
          "**/tests/**",
          "apps/web/src/components/ui/**",
          "packages/db/migrations/**",
          "tools/oxlint-plugin/**",
        ],
        rules: {
          "cs-grenade/copy-style": "error",
          "cs-grenade/error-message-wording": "error",
        },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
  },
});
