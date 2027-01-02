import type { ESTree, SourceCode } from "vite-plus/lint/plugins";

import { Array, Option } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const isMultiline = ({ loc }: ESTree.Node) => loc.end.line > loc.start.line;

const isBlockStatement = ({ type }: ESTree.Node) =>
  type === "IfStatement" ||
  type === "TryStatement" ||
  type === "ForOfStatement" ||
  type === "ForInStatement" ||
  type === "ForStatement" ||
  type === "WhileStatement" ||
  type === "DoWhileStatement";

const declaredNameOf = (statement: ESTree.Node): string | undefined => {
  if (statement.type === "ExportNamedDeclaration" && statement.declaration !== null) {
    return declaredNameOf(statement.declaration);
  }

  if (statement.type === "VariableDeclaration") {
    const id = statement.declarations[0]?.id;

    return id?.type === "Identifier" ? id.name : undefined;
  }

  return statement.type === "TSTypeAliasDeclaration" ? statement.id.name : undefined;
};

interface Neighbors {
  readonly previous: ESTree.Node;
  readonly next: ESTree.Node;
}

const isSchemaWithItsType = ({ previous, next }: Neighbors) => {
  const name = declaredNameOf(previous);

  return name !== undefined && name === declaredNameOf(next);
};

const separatesDefinitions = ({ previous, next }: Neighbors) =>
  next.type !== "ImportDeclaration" &&
  (isMultiline(previous) || isMultiline(next)) &&
  !isSchemaWithItsType({ previous, next });

const separatesPhases = ({ previous, next }: Neighbors) =>
  next.type === "ReturnStatement" || (isBlockStatement(previous) && isMultiline(previous));

const endOfLineOf = (sourceCode: SourceCode, { previous, next }: Neighbors) =>
  Option.getOrElse(
    Array.findLast(
      sourceCode.getCommentsBefore(next),
      (comment) => comment.loc.start.line === previous.loc.end.line,
    ),
    () => previous,
  );

const startOf = (sourceCode: SourceCode, { previous, next }: Neighbors) =>
  Option.getOrElse(
    Array.findFirst(
      sourceCode.getCommentsBefore(next),
      (comment) => comment.loc.start.line > previous.loc.end.line,
    ),
    () => next,
  );

export const blankLines = defineRule({
  meta: {
    type: "layout",
    fixable: "whitespace",
    messages: {
      definition: "Put a blank line between these definitions.",
      phase: "Put a blank line after this block, or before this `return`.",
    },
  },
  create(context) {
    const { sourceCode } = context;

    const check = (
      statements: ReadonlyArray<ESTree.Node>,
      {
        separates,
        messageId,
      }: { readonly separates: (neighbors: Neighbors) => boolean; readonly messageId: string },
    ) => {
      for (const [previous, next] of Array.zip(statements, Array.drop(statements, 1))) {
        const neighbors = { previous, next };
        const end = endOfLineOf(sourceCode, neighbors);
        const gap = startOf(sourceCode, neighbors).loc.start.line - end.loc.end.line;
        if (gap === 1 && separates(neighbors)) {
          context.report({
            node: next,
            messageId,
            fix: (fixer) => fixer.insertTextAfter(end, "\n"),
          });
        }
      }
    };

    return {
      Program: ({ body }) =>
        check(body, { separates: separatesDefinitions, messageId: "definition" }),
      BlockStatement: ({ body }) => check(body, { separates: separatesPhases, messageId: "phase" }),
    };
  },
});
