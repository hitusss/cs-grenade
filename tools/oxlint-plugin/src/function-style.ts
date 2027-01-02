import { defineRule } from "vite-plus/lint/plugins";

const componentOrHook = /^(?:[A-Z]|use[A-Z])/;

export const functionStyle = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      declaration:
        "Write a plain function as a `const` arrow. Only components and hooks are function declarations.",
      hook: "Write this hook as a function declaration.",
    },
  },
  create: (context) => ({
    FunctionDeclaration(node) {
      if (node.id !== null && !node.generator && !componentOrHook.test(node.id.name)) {
        context.report({ node, messageId: "declaration" });
      }
    },
    "VariableDeclarator[id.name=/^use[A-Z]/][init.type='ArrowFunctionExpression']"(node) {
      context.report({ node, messageId: "hook" });
    },
  }),
});
