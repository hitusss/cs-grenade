import type { ESTree } from "vite-plus/lint/plugins";

import { Array, Option, pipe } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const isFunction = (node: ESTree.Node) =>
  node.type === "FunctionDeclaration" ||
  node.type === "FunctionExpression" ||
  node.type === "ArrowFunctionExpression";

const isDelegatedYield = (node: ESTree.Node | null) =>
  node?.type === "YieldExpression" && node.delegate;

export const blankLineBeforeReturn = defineRule({
  meta: {
    type: "layout",
    fixable: "whitespace",
    messages: {
      missing: "Put one blank line between the last `yield*` statement and the return.",
    },
  },
  create(context) {
    const { text } = context.sourceCode;
    const yielding = new WeakSet<ESTree.Node>();

    const lineEndAfter = (offset: number) => {
      const lineEnd = text.indexOf("\n", offset);
      return lineEnd === -1 ? text.length : lineEnd;
    };

    const hasBlankLineBetween = ({
      before,
      after,
    }: {
      readonly before: ESTree.Node;
      readonly after: ESTree.Node;
    }) => /\n[ \t\r]*\n/.test(text.slice(before.range[1], after.range[0]));

    return {
      YieldExpression(node) {
        if (!node.delegate) {
          return;
        }

        let ancestor: ESTree.Node | null = node;
        while (ancestor !== null && !isFunction(ancestor)) {
          yielding.add(ancestor);
          ancestor = ancestor.parent;
        }
      },
      ReturnStatement(node) {
        if (
          node.argument === null ||
          isDelegatedYield(node.argument) ||
          node.parent.type !== "BlockStatement"
        ) {
          return;
        }

        const earlier = Array.takeWhile(node.parent.body, (statement) => statement !== node);
        const sinceLastYield = pipe(
          Array.findLastIndex(earlier, (statement) => yielding.has(statement)),
          Option.map((index) => Array.drop(earlier, index)),
          Option.getOrElse(() => []),
        );
        const previous = Array.last(sinceLastYield);
        if (Option.isNone(previous)) {
          return;
        }

        const followers = [...Array.drop(sinceLastYield, 1), node];
        const isSeparated = Array.some(Array.zip(sinceLastYield, followers), ([before, after]) =>
          hasBlankLineBetween({ before, after }),
        );
        if (isSeparated) {
          return;
        }

        const trailingCommentsEnd = Array.reduce(
          context.sourceCode.getCommentsBefore(node),
          previous.value.range[1],
          (end, comment) => (comment.range[0] < lineEndAfter(end) ? comment.range[1] : end),
        );
        const lineEnd = lineEndAfter(trailingCommentsEnd);
        const isOnSameLine = lineEnd > node.range[0];
        context.report({
          node,
          messageId: "missing",
          fix: (fixer) =>
            isOnSameLine
              ? fixer.insertTextBefore(node, "\n\n")
              : fixer.insertTextBeforeRange([lineEnd, lineEnd], "\n"),
        });
      },
    };
  },
});
