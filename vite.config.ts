import { recommended as effect } from "@effect/tsgo/oxlint-presets";
import { Array } from "effect";
import { defineConfig } from "vite-plus";

const fromShell = {
  group: ["@/features/shell/**"],
  message: "The shell combines features, so no feature imports it.",
};

const fromParentFolder = {
  group: ["../**"],
  message: "Import from another folder through `@/`.",
};

const mutatorsOutsideActions = {
  group: ["@cs-grenade/sync"],
  importNames: ["mutators"],
  message: "Call mutators in a `*-actions.ts` module, and run what it returns through `useMutate`.",
};

const oneNullishConversion = Array.map(["fromNullOr", "fromUndefinedOr"], (property) => ({
  object: "Option",
  property,
  message: "Use `Option.fromNullishOr`.",
}));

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
    sortTailwindcss: { stylesheet: "./apps/web/src/styles.css", functions: ["cn", "cva"] },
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
    extends: [effect],
    plugins: ["eslint", "typescript", "unicorn", "oxc", "import", "vitest", "effecttsgo"],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "cs-grenade", specifier: "./tools/oxlint-plugin/src/index.ts" },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
      denyWarnings: true,
      reportUnusedDisableDirectives: "error",
    },
    rules: {
      // Oxlint misses reads of a private member through a generator's typed `this`:
      // https://github.com/oxc-project/oxc/issues/31538
      "no-unused-private-class-members": "off",
      curly: "error",
      "sort-imports": ["error", { ignoreDeclarationSort: true, ignoreCase: true }],
      "typescript/ban-ts-comment": "error",
      "typescript/array-type": ["error", { default: "array", readonly: "generic" }],
      "typescript/consistent-type-definitions": ["error", "interface"],
      "typescript/no-deprecated": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-unsafe-type-assertion": "error",
      "typescript/consistent-type-imports": [
        "error",
        { fixStyle: "separate-type-imports", disallowTypeAnnotations: false },
      ],
      "import/consistent-type-specifier-style": ["error", "prefer-top-level"],
      "import/no-cycle": "error",
      "import/no-duplicates": "error",
      "import/extensions": [
        "error",
        "ignorePackages",
        {
          pattern: { ts: "always", tsx: "always" },
          pathGroupOverrides: [{ pattern: "@/**", action: "ignore" }],
        },
      ],
      "unicorn/numeric-separators-style": "error",
      "vitest/consistent-test-it": ["error", { fn: "test", withinDescribe: "test" }],
      "vitest/no-conditional-expect": "off",
      "vitest/prefer-called-once": "error",
      "vitest/require-mock-type-parameters": "off",
      "vitest/require-to-throw-message": "off",
      "effecttsgo/any-unknown-in-error-context": "off",
      "effecttsgo/catch-to-ignore": "off",
      "effecttsgo/catch-to-or-else-succeed": "off",
      "effecttsgo/match-to-result-or-option": "off",
      "effecttsgo/crypto-random-uuid": "error",
      "effecttsgo/crypto-random-uuid-in-effect": "error",
      "effecttsgo/extends-native-error": "error",
      "effecttsgo/for-loop-push-to-for-each": "error",
      "effecttsgo/global-date": "error",
      "effecttsgo/global-date-in-effect": "error",
      "effecttsgo/global-random": "error",
      "effecttsgo/global-random-in-effect": "error",
      "effecttsgo/prefer-barrel-import": "error",
      "effecttsgo/prefer-effect-array": "error",
      "effecttsgo/prefer-effect-record": "error",
      "effecttsgo/prefer-schema-type-property": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
      "cs-grenade/blank-lines": "error",
      "cs-grenade/copy-style": "error",
      "cs-grenade/function-style": "error",
      "cs-grenade/no-inline-yield": "error",
      "cs-grenade/no-nested-ternary": "error",
      "cs-grenade/no-switch": "error",
      "cs-grenade/qualify-native-globals": "error",
      "cs-grenade/readonly-options": "error",
      "cs-grenade/tagged-error-carries-data": "error",
      "effecttsgo/deterministic-keys": "error",
    },
    overrides: [
      {
        files: ["apps/web/**"],
        plugins: ["react", "jsx-a11y"],
        rules: {
          "import/extensions": ["error", "ignorePackages", { ts: "never", tsx: "never" }],
          "react/exhaustive-deps": "error",
          "react/function-component-definition": [
            "error",
            { namedComponents: "function-declaration", unnamedComponents: "arrow-function" },
          ],
          "react/purity": "error",
          "react/rules-of-hooks": "error",
          "react/preserve-manual-memoization": "off",
          "react/refs": "off",
          "react/set-state-in-effect": "off",
          "jsx-a11y/label-has-associated-control": "off",
          "jsx-a11y/media-has-caption": "off",
          "jsx-a11y/no-autofocus": "off",
          "jsx-a11y/no-noninteractive-element-interactions": ["error", { handlers: ["onClick"] }],
          "jsx-a11y/no-static-element-interactions": ["error", { handlers: ["onClick"] }],
          "jsx-a11y/prefer-tag-over-role": "off",
        },
      },
      {
        files: ["{apps,packages}/*/src/**"],
        rules: { "cs-grenade/span-name": "error" },
      },
      {
        files: ["apps/web/src/**", "packages/{contracts,observability,sync,utils}/src/**"],
        rules: { "no-restricted-globals": ["error", "Buffer", "process"] },
      },
      {
        files: ["apps/{server,web}/src/**"],
        rules: { "no-restricted-imports": ["error", { patterns: [fromParentFolder] }] },
      },
      {
        files: ["apps/web/src/features/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            { patterns: [fromParentFolder, fromShell, mutatorsOutsideActions] },
          ],
        },
      },
      {
        files: [
          "apps/web/src/features/**/*-actions.ts",
          "apps/web/src/features/sync/sync-provider.tsx",
        ],
        rules: {
          "no-restricted-imports": ["error", { patterns: [fromParentFolder, fromShell] }],
        },
      },
      {
        files: ["apps/web/src/features/shell/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            { patterns: [fromParentFolder, mutatorsOutsideActions] },
          ],
        },
      },
      {
        files: ["**/src/**"],
        rules: {
          "typescript/no-non-null-assertion": "error",
          "no-restricted-properties": [
            "error",
            ...oneNullishConversion,
            ...Array.map(["ignore", "option", "orElseSucceed"], (property) => ({
              object: "Effect",
              property,
              message:
                "It also hides failures added later. Catch the tags you mean to drop by name.",
            })),
          ],
        },
      },
      {
        files: ["**/tests/**"],
        excludeFiles: [
          "{apps/server,infra,packages/*,tools/*}/tests/**/*.test.ts",
          "apps/web/tests/unit/**/*.test.{ts,tsx}",
          "apps/web/tests/browser/**/*.browser.{ts,tsx}",
          "apps/web/tests/e2e/**/*.e2e.ts",
        ],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  group: ["vite-plus/test", "@effect/vitest", "@playwright/test"],
                  importNames: ["describe", "it", "layer", "test"],
                  message:
                    "No runner finds tests in this file. Use a folder and suffix that CODING_STANDARDS.md lists.",
                },
              ],
            },
          ],
        },
      },
      {
        files: ["**/tests/**"],
        rules: {
          "no-restricted-properties": [
            "error",
            ...oneNullishConversion,
            {
              object: "assert",
              property: "deepStrictEqual",
              message: "Use `assert.deepEqual`. In Chai it is the same strict check.",
            },
          ],
        },
      },
      {
        files: ["infra/**", "packages/*/scripts/**", "packages/db/src/testing.ts", "**/tests/**"],
        rules: {
          "cs-grenade/tagged-error-carries-data": ["error", { printedByRunner: true }],
        },
      },
      {
        files: ["**/tests/**", "apps/web/src/components/ui/**", "tools/oxlint-plugin/**"],
        rules: { "cs-grenade/copy-style": "off" },
      },
      {
        files: ["apps/web/src/components/ui/**"],
        rules: {
          "sort-imports": "off",
          "typescript/no-unsafe-type-assertion": "off",
        },
      },
      {
        files: ["**/*.gen.ts"],
        rules: {
          "typescript/no-unsafe-type-assertion": "off",
          "cs-grenade/blank-lines": "off",
          "cs-grenade/copy-style": "off",
          "cs-grenade/qualify-native-globals": "off",
        },
      },
    ],
  },
  run: {
    cache: true,
  },
});
