import type { ESTree } from "vite-plus/lint/plugins";

import { readFileSync } from "node:fs";
import { Array, pipe } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const curlyApostrophe = /[‘’]/;

const uncontracted =
  /\b(?:cannot|(?:do|does|did|is|are|was|were|has|have|had|will|would|should|can) not)\b(?! null\b)/i;

const contractedCouldNot = /\bcouldn't\b/i;

const sqlComment = /^\s*--/;

const sentenceStart = /^\s*[A-Z][a-z']*\s/;

const ordinaryWords = ["access", "grenade", "invite", "permission", "setup"];

const glossary = readFileSync(new URL("../../../GLOSSARY.md", import.meta.url), "utf8");

const lowercaseTerms = pipe(
  Array.fromIterable(glossary.matchAll(/^\*\*([^*@]+)\*\*:/gm)),
  Array.map(([, term = ""]) => term.toLowerCase()),
  Array.filter((term) => !Array.contains(ordinaryWords, term)),
);

const lowercaseTerm = new globalThis.RegExp(`\\b(?:${Array.join(lowercaseTerms, "|")})s?\\b`);

export const copyStyle = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      apostrophe: "Use a straight apostrophe (') in copy, so that a search for the text finds it.",
      contraction: "Use a contraction instead of `{{phrase}}`, such as can't, isn't or don't.",
      glossaryTerm: "Capitalize `{{term}}`, as GLOSSARY.md does.",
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

    const checkTerms = (node: ESTree.Node, text: string) => {
      const term = lowercaseTerm.exec(text.replaceAll(/\s+/g, " "))?.[0];
      if (term !== undefined) {
        context.report({ node, messageId: "glossaryTerm", data: { term } });
      }
    };

    return {
      Literal(node) {
        if (typeof node.value === "string") {
          check(node, node.value);
          if (sentenceStart.test(node.value)) {
            checkTerms(node, node.value);
          }
        }
      },
      TemplateLiteral(node) {
        const texts = Array.map(node.quasis, ({ value }) => value.cooked ?? value.raw);
        if (sentenceStart.test(texts[0] ?? "")) {
          checkTerms(node, Array.join(texts, "…"));
        }
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? node.value.raw);
      },
      JSXText(node) {
        check(node, node.value);
        checkTerms(node, node.value);
      },
    };
  },
});
