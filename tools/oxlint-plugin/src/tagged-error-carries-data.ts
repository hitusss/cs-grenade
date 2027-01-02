import type { ESTree } from "vite-plus/lint/plugins";

import { Array } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const untaggedKinds: globalThis.Record<string, string> = {
  Literal: "a literal value",
  TemplateLiteral: "text",
  ObjectExpression: "a plain object",
};

const withoutTypeWrapper = (node: ESTree.Node | undefined): ESTree.Node | undefined =>
  node?.type === "TSAsExpression" ||
  node?.type === "TSSatisfiesExpression" ||
  node?.type === "TSNonNullExpression"
    ? withoutTypeWrapper(node.expression)
    : node;

const untaggedKindOf = (failure: ESTree.Node | undefined) => {
  const value = withoutTypeWrapper(failure);

  return value?.type === "Identifier" && value.name === "undefined"
    ? "undefined"
    : untaggedKinds[value?.type ?? ""];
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
  ((member.key.type === "Identifier" && !member.computed && member.key.name === name) ||
    (member.key.type === "Literal" && member.key.value === name));

const isSchemaError = ({ superClass }: ESTree.Class) =>
  superClass?.type === "CallExpression" &&
  superClass.callee.type === "CallExpression" &&
  isTaggedErrorOf("Schema", superClass.callee.callee);

const isDataError = ({ superClass }: ESTree.Class) =>
  superClass?.type === "CallExpression" && isTaggedErrorOf("Data", superClass.callee);

const isSchemaStruct = (node: ESTree.Node | undefined): node is ESTree.CallExpression =>
  node?.type === "CallExpression" &&
  node.callee.type === "MemberExpression" &&
  node.callee.object.type === "Identifier" &&
  node.callee.object.name === "Schema" &&
  node.callee.property.type === "Identifier" &&
  node.callee.property.name === "Struct";

const isReadonlyType = (node: ESTree.Node | undefined): node is ESTree.TSTypeReference =>
  node?.type === "TSTypeReference" &&
  node.typeName.type === "Identifier" &&
  node.typeName.name === "Readonly";

const schemaFieldsOf = ({ superClass }: ESTree.Class): ReadonlyArray<ESTree.Node> => {
  const argument = superClass?.type === "CallExpression" ? superClass.arguments[1] : undefined;
  const fields = isSchemaStruct(argument) ? argument.arguments[0] : argument;

  return fields?.type === "ObjectExpression" ? fields.properties : [];
};

const dataFieldsOf = ({ superTypeArguments }: ESTree.Class): ReadonlyArray<ESTree.Node> => {
  const argument = superTypeArguments?.params[0];
  const fields = isReadonlyType(argument) ? argument.typeArguments?.params[0] : argument;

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
        const kind = untaggedKindOf(node.arguments[0]);
        if (kind !== undefined) {
          context.report({ node, messageId: "untaggedFailure", data: { kind } });
        }
      },
    };
  },
});
