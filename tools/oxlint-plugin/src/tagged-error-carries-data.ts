import type { ESTree } from "vite-plus/lint/plugins";

import { Array } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const untaggedKinds: globalThis.Record<string, string> = {
  Literal: "a literal value",
  TemplateLiteral: "text",
  ObjectExpression: "a plain object",
};

const isTaggedErrorOf = (module: "Data" | "Schema", node: ESTree.Node) =>
  node.type === "MemberExpression" &&
  node.object.type === "Identifier" &&
  node.object.name === module &&
  node.property.type === "Identifier" &&
  node.property.name === "TaggedError";

const isNamed = (name: string) => (member: ESTree.Node) =>
  (member.type === "Property" ||
    member.type === "TSPropertySignature" ||
    member.type === "MethodDefinition" ||
    member.type === "PropertyDefinition") &&
  member.key.type === "Identifier" &&
  member.key.name === name;

const isSchemaError = ({ superClass }: ESTree.Class) =>
  superClass?.type === "CallExpression" &&
  superClass.callee.type === "CallExpression" &&
  isTaggedErrorOf("Schema", superClass.callee.callee);

const isDataError = ({ superClass }: ESTree.Class) =>
  superClass?.type === "CallExpression" && isTaggedErrorOf("Data", superClass.callee);

const schemaFieldsOf = ({ superClass }: ESTree.Class): ReadonlyArray<ESTree.Node> => {
  const fields = superClass?.type === "CallExpression" ? superClass.arguments[1] : undefined;
  return fields?.type === "ObjectExpression" ? fields.properties : [];
};

const dataFieldsOf = ({ superTypeArguments }: ESTree.Class): ReadonlyArray<ESTree.Node> => {
  const fields = superTypeArguments?.params[0];
  return fields?.type === "TSTypeLiteral" ? fields.members : [];
};

export const taggedErrorCarriesData = defineRule({
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { printedByRunner: { type: "boolean" } },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ printedByRunner: false }],
    messages: {
      wordingField:
        "Remove `message` from this error's fields. Carry the data the wording needs and write the message where the error is shown.",
      wordingMember:
        "Move this error's message to where the error is shown. Only an error that a runner prints words itself.",
      causeInData: "Declare this error with Schema.TaggedError because it carries a `cause`.",
      untaggedFailure:
        "Fail with a tagged error instead of {{kind}}, so that callers can handle this reason by its tag.",
    },
  },
  create(context) {
    const [options] = context.options;
    const printedByRunner =
      typeof options === "object" &&
      options !== null &&
      "printedByRunner" in options &&
      options.printedByRunner === true;

    const check = (node: ESTree.Class) => {
      const isData = isDataError(node);
      if (!isData && !isSchemaError(node)) {
        return;
      }

      const fields = isData ? dataFieldsOf(node) : schemaFieldsOf(node);
      for (const field of Array.filter(fields, isNamed("message"))) {
        context.report({ node: field, messageId: "wordingField" });
      }

      if (isData) {
        for (const field of Array.filter(fields, isNamed("cause"))) {
          context.report({ node: field, messageId: "causeInData" });
        }
      }

      if (!printedByRunner) {
        for (const member of Array.filter(node.body.body, isNamed("message"))) {
          context.report({ node: member, messageId: "wordingMember" });
        }
      }
    };

    return {
      ClassDeclaration: check,
      ClassExpression: check,
      'CallExpression[callee.object.name="Effect"][callee.property.name="fail"]'(
        node: ESTree.CallExpression,
      ) {
        const kind = untaggedKinds[node.arguments[0]?.type ?? ""];
        if (kind !== undefined) {
          context.report({ node, messageId: "untaggedFailure", data: { kind } });
        }
      },
    };
  },
});
