import type { ESTree } from "vite-plus/lint/plugins";

import { Array } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const messageNames = /(?:message|messages|warning)$/i;
const messageCalls = /^(?:submitFailed|failed|unauthorized|logError|logWarning|logFatal)$/;
const messageFiles = /-messages?\.tsx?$/;

const vagueWords =
  /\b(?:something went wrong|an? (?:unknown )?error (?:has )?occurred|unknown error)\b/i;
const alarmingWords =
  /!|\p{Extended_Pictographic}|\b(?:oops|uh-oh|whoops|illegal|stupid|you (?:broke|forgot|failed|must))\b/iu;
const failureWords =
  /\b(?:could not|couldn[’']t|cannot|can[’']t|failed|failure|invalid|no longer|not found|is missing|unavailable|unexpected(?:ly)?|too (?:long|large|many)|must be|refused|rejected|already (?:exists|has)|does not|doesn[’']t|isn[’']t)\b/i;
const sentenceEnd = /(?<!\b(?:e\.g|i\.e))[.!?](?=\s|$)/gi;
const insertedValue = "{…}";

const nameOf = (node: ESTree.Node | null): string => {
  if (node?.type === "Identifier") {
    return node.name;
  }

  return node?.type === "MemberExpression" ? nameOf(node.property) : "";
};

const passesThrough = ({
  parent,
  child,
}: {
  readonly parent: ESTree.Node;
  readonly child: ESTree.Node;
}) => {
  if (parent.type === "ConditionalExpression" || parent.type === "IfStatement") {
    return parent.test !== child;
  }

  if (parent.type === "LogicalExpression") {
    return parent.right === child;
  }

  if (parent.type === "CallExpression" || parent.type === "NewExpression") {
    return parent.callee !== child;
  }

  return (
    parent.type === "Property" ||
    parent.type === "ObjectExpression" ||
    parent.type === "ArrowFunctionExpression" ||
    parent.type === "FunctionExpression" ||
    parent.type === "BlockStatement" ||
    parent.type === "ReturnStatement" ||
    parent.type === "TSAsExpression" ||
    parent.type === "TSSatisfiesExpression"
  );
};

const isAlertRole = (value: ESTree.JSXAttribute["value"]) => {
  const role = value?.type === "JSXExpressionContainer" ? value.expression : value;
  return role?.type === "Literal" && role.value === "alert";
};

const isAlert = (node: ESTree.Node | null) =>
  node?.type === "JSXElement" &&
  Array.some(
    node.openingElement.attributes,
    (attribute) =>
      attribute.type === "JSXAttribute" &&
      attribute.name.name === "role" &&
      isAlertRole(attribute.value),
  );

const holdsMessages = (node: ESTree.Node, filename: string) =>
  (node.type === "Property" && messageNames.test(nameOf(node.key))) ||
  (node.type === "CallExpression" && messageCalls.test(nameOf(node.callee))) ||
  (node.type === "NewExpression" && nameOf(node.callee) === "Error") ||
  (node.type === "VariableDeclarator" &&
    (messageNames.test(nameOf(node.id)) || messageFiles.test(filename))) ||
  (node.type === "JSXExpressionContainer" && isAlert(node.parent)) ||
  (node.type === "MethodDefinition" && nameOf(node.key) === "message");

const isShownAsMessage = (node: ESTree.Node, filename: string): boolean => {
  const { parent } = node;
  if (parent === null) {
    return false;
  }

  const isCallee =
    (parent.type === "CallExpression" || parent.type === "NewExpression") && parent.callee === node;
  return (
    (!isCallee && holdsMessages(parent, filename)) ||
    (passesThrough({ parent, child: node }) && isShownAsMessage(parent, filename))
  );
};

const isSentence = (text: string) => text.split(/\s+/).length > 2 && !text.includes("\n");

const describesFailure = (text: string) => /^[A-Z@{]/.test(text) && failureWords.test(text);

const isTitle = ({ parent }: ESTree.Node) =>
  parent?.type === "JSXAttribute" && parent.name.name === "title";

const alertTextOf = (node: ESTree.JSXElement) =>
  Array.map(node.children, (child) => (child.type === "JSXText" ? child.value : insertedValue))
    .join("")
    .replaceAll(/\s+/g, " ")
    .trim();

export const errorMessageWording = defineRule({
  meta: {
    type: "problem",
    messages: {
      searchable:
        "Start this message with fixed text that says what failed, so that searching for it finds this line.",
      wayForward:
        "Say what failed and why, then end this message with one way forward in a sentence of its own: what to correct, retry or check.",
      vague: "Say what failed and why instead of `{{phrase}}`.",
      tone: "Use calm, direct words instead of `{{phrase}}`.",
    },
  },
  create(context) {
    const check = (
      node: ESTree.Node,
      { text, isShown }: { readonly text: string; readonly isShown: boolean },
    ) => {
      const sentenceCount = text.match(sentenceEnd)?.length ?? 0;
      const isMessage =
        describesFailure(text) || (isShown && (sentenceCount > 0 || vagueWords.test(text)));
      if (!isMessage || !isSentence(text) || isTitle(node)) {
        return;
      }

      if (text.startsWith(insertedValue)) {
        context.report({ node, messageId: "searchable" });
      }

      if (sentenceCount < 2 && !text.endsWith(insertedValue)) {
        context.report({ node, messageId: "wayForward" });
      }

      const vaguePhrase = vagueWords.exec(text)?.[0];
      if (vaguePhrase !== undefined) {
        context.report({ node, messageId: "vague", data: { phrase: vaguePhrase } });
      }

      const alarmingPhrase = alarmingWords.exec(text)?.[0];
      if (alarmingPhrase !== undefined) {
        context.report({ node, messageId: "tone", data: { phrase: alarmingPhrase } });
      }
    };

    return {
      Literal(node) {
        if (typeof node.value === "string") {
          check(node, { text: node.value, isShown: isShownAsMessage(node, context.filename) });
        }
      },
      TemplateLiteral(node) {
        const text = Array.map(node.quasis, ({ value }) => value.cooked ?? value.raw).join(
          insertedValue,
        );
        check(node, { text, isShown: isShownAsMessage(node, context.filename) });
      },
      JSXElement(node) {
        if (isAlert(node)) {
          check(node, { text: alertTextOf(node), isShown: true });
        }
      },
    };
  },
});
