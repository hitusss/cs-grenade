import type { ESTree } from "vite-plus/lint/plugins";

import { Array } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const nodeCryptoSources = ["node:crypto", "crypto"];
const cryptoRandomNames = ["randomBytes", "randomUUID"];

const ambientCalls = ["Date.now", "Math.random", "crypto.randomBytes", "crypto.randomUUID"];

const pathOf = (node: ESTree.Node): string => {
  if (node.type === "Identifier") {
    return node.name;
  }

  return node.type === "MemberExpression" && !node.computed
    ? `${pathOf(node.object)}.${pathOf(node.property)}`
    : "";
};

const globalPathOf = (node: ESTree.Node) => pathOf(node).replace(/^globalThis\./, "");

export const noAmbientTimeOrRandomness = defineRule({
  meta: {
    type: "problem",
    messages: {
      ambient:
        "Do not read the time or randomness directly with {{source}}. Use Effect's Clock, DateTime, Random or SecureRandom service.",
    },
  },
  create: (context) => ({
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
    ImportDeclaration(node) {
      if (!Array.contains(nodeCryptoSources, node.source.value)) {
        return;
      }

      for (const specifier of node.specifiers) {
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
  }),
});
