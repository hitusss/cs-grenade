import type { ESTree } from "vite-plus/lint/plugins";

import { defineRule } from "vite-plus/lint/plugins";

const isPartOf = ({
  parent,
  value,
}: {
  readonly parent: ESTree.Node;
  readonly value: ESTree.Node;
}) =>
  parent.type === "TSAsExpression" ||
  parent.type === "TSSatisfiesExpression" ||
  parent.type === "TSNonNullExpression" ||
  parent.type === "MemberExpression" ||
  parent.type === "ChainExpression" ||
  parent.type === "TemplateLiteral" ||
  parent.type === "BinaryExpression" ||
  parent.type === "LogicalExpression" ||
  parent.type === "UnaryExpression" ||
  (parent.type === "ConditionalExpression" && parent.test === value) ||
  (parent.type === "CallExpression" && parent.callee === value);

const isInline = (value: ESTree.Node): boolean => {
  const { parent } = value;
  if (parent === null) {
    return false;
  }

  return (
    (isPartOf({ parent, value }) && isInline(parent)) ||
    parent.type === "ArrayExpression" ||
    parent.type === "SpreadElement" ||
    (parent.type === "Property" && parent.value === value) ||
    (parent.type === "ConditionalExpression" && parent.test !== value) ||
    ((parent.type === "CallExpression" || parent.type === "NewExpression") &&
      parent.callee !== value)
  );
};

export const noInlineYield = defineRule({
  meta: {
    type: "problem",
    messages: {
      inline:
        "Bind this `yield*` to a name before the object, array, argument list or ternary that uses it.",
    },
  },
  create: (context) => ({
    YieldExpression(node) {
      if (node.delegate && isInline(node)) {
        context.report({ node, messageId: "inline" });
      }
    },
  }),
});
