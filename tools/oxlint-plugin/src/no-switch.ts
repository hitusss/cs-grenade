import { defineRule } from "vite-plus/lint/plugins";

export const noSwitch = defineRule({
  meta: {
    type: "problem",
    messages: {
      switch:
        "Do not use switch. Use the union's own matcher, a typed handler record or an exhaustive Effect Match.",
    },
  },
  create: (context) => ({
    SwitchStatement(node) {
      context.report({ node, messageId: "switch" });
    },
  }),
});
