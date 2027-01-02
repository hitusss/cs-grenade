import type { ESTree } from "vite-plus/lint/plugins";

import { Array } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const operationName = /^[A-Z][A-Za-z]*\.[a-z][A-Za-z]*$/;

const isOtherName = (argument: ESTree.Node) =>
  argument.type === "TemplateLiteral" ||
  (argument.type === "Literal" &&
    typeof argument.value === "string" &&
    !operationName.test(argument.value));

export const spanName = defineRule({
  meta: {
    type: "problem",
    messages: {
      pattern:
        "Name this span with a fixed `Feature.operation` literal in letters alone. Workers export every name that fits this pattern, so a name built from data would leak it.",
    },
  },
  create: (context) => ({
    "CallExpression[callee.object.name='Effect'][callee.property.name=/^(?:fn|withSpan)$/]"(
      node: ESTree.CallExpression,
    ) {
      for (const argument of Array.filter(node.arguments, isOtherName)) {
        context.report({ node: argument, messageId: "pattern" });
      }
    },
  }),
});
