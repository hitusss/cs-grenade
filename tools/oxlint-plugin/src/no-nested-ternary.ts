import { defineRule } from "vite-plus/lint/plugins";

export const noNestedTernary = defineRule({
  meta: {
    type: "problem",
    messages: {
      nested:
        "Do not put one ternary inside another. Use a match for named cases or a braced if/else for predicates.",
    },
  },
  create: (context) => ({
    "ConditionalExpression ConditionalExpression"(node) {
      context.report({ node, messageId: "nested" });
    },
  }),
});
