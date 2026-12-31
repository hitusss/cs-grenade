import type { ESTree } from "vite-plus/lint/plugins";

import { Array } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const nodeCryptoSources = ["node:crypto", "crypto"];
const cryptoRandomNames = ["getRandomValues", "randomBytes", "randomInt", "randomUUID"];

const ambientCalls = [
  "Date.now",
  "Math.random",
  ...Array.map(cryptoRandomNames, (name) => `crypto.${name}`),
];

const keyOf = (key: ESTree.Node, computed: boolean) => {
  if (key.type === "Literal") {
    return globalThis.String(key.value);
  }

  return key.type === "Identifier" && !computed ? key.name : "";
};

const pathOf = (node: ESTree.Node): string => {
  if (node.type === "Identifier") {
    return node.name;
  }

  return node.type === "MemberExpression"
    ? `${pathOf(node.object)}.${keyOf(node.property, node.computed)}`
    : "";
};

export const noAmbientTimeOrRandomness = defineRule({
  meta: {
    type: "problem",
    messages: {
      ambient:
        "Do not read the time or randomness directly with {{source}}. Use Effect's Clock, DateTime, Random or SecureRandom service.",
    },
  },
  create(context) {
    const cryptoModuleNames = new globalThis.Set<string>();

    const globalPathOf = (node: ESTree.Node) => {
      const [root = "", ...rest] = pathOf(node)
        .replace(/^globalThis\./, "")
        .split(".");
      return [cryptoModuleNames.has(root) ? "crypto" : root, ...rest].join(".");
    };

    return {
      NewExpression(node) {
        if (globalPathOf(node.callee) === "Date" && Array.isReadonlyArrayEmpty(node.arguments)) {
          context.report({ node, messageId: "ambient", data: { source: "new Date()" } });
        }
      },
      CallExpression(node) {
        if (globalPathOf(node.callee) === "Date") {
          context.report({ node, messageId: "ambient", data: { source: "Date()" } });
        }
      },
      MemberExpression(node) {
        const source = globalPathOf(node);
        if (Array.contains(ambientCalls, source)) {
          context.report({ node, messageId: "ambient", data: { source } });
        }
      },
      VariableDeclarator(node) {
        if (node.id.type !== "ObjectPattern" || node.init === null) {
          return;
        }

        const owner = globalPathOf(node.init);
        for (const property of node.id.properties) {
          const source =
            property.type === "Property"
              ? `${owner}.${keyOf(property.key, property.computed)}`
              : "";
          if (Array.contains(ambientCalls, source)) {
            context.report({ node: property, messageId: "ambient", data: { source } });
          }
        }
      },
      ImportDeclaration(node) {
        if (!Array.contains(nodeCryptoSources, node.source.value)) {
          return;
        }

        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") {
            cryptoModuleNames.add(specifier.local.name);
          }

          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported.type === "Identifier" &&
            Array.contains(cryptoRandomNames, specifier.imported.name)
          ) {
            context.report({
              node: specifier,
              messageId: "ambient",
              data: { source: specifier.imported.name },
            });
          }
        }
      },
    };
  },
});
