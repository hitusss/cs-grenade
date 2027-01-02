import type { ESTree } from "vite-plus/lint/plugins";

import { defineRule } from "vite-plus/lint/plugins";

const curlyApostrophe = /[‘’]/;

const uncontracted =
  /\b(?:cannot|(?:do|does|did|is|are|was|were|has|have|had|will|would|should|can) not)\b(?! null\b)/i;

const contractedCouldNot = /\bcouldn't\b/i;

const sqlComment = /^\s*--/;

export const copyStyle = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      apostrophe: "Use a straight apostrophe (') in copy, so that a search for the text finds it.",
      contraction: "Use a contraction instead of `{{phrase}}`, such as can't, isn't or don't.",
      couldNot: "Write `could not` in full, as every other failure message does.",
    },
  },
  create(context) {
    const check = (node: ESTree.Node, text: string) => {
      if (curlyApostrophe.test(text)) {
        context.report({ node, messageId: "apostrophe" });
      }

      const phrase = uncontracted.exec(text.replaceAll(/\s+/g, " "))?.[0];
      if (phrase !== undefined && !sqlComment.test(text)) {
        context.report({ node, messageId: "contraction", data: { phrase } });
      }

      if (contractedCouldNot.test(text)) {
        context.report({ node, messageId: "couldNot" });
      }
    };

    return {
      Literal(node) {
        if (typeof node.value === "string") {
          check(node, node.value);
        }
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? node.value.raw);
      },
      JSXText(node) {
        check(node, node.value);
      },
    };
  },
});
