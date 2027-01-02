import type { ESTree } from "vite-plus/lint/plugins";

import { Array } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

type FunctionNode = ESTree.Function | ESTree.ArrowFunctionExpression;

const optionsTypeOf = (parameter: ESTree.ParamPattern) => {
  const pattern = parameter.type === "AssignmentPattern" ? parameter.left : parameter;
  const type = "typeAnnotation" in pattern ? pattern.typeAnnotation?.typeAnnotation : undefined;

  return type?.type === "TSTypeLiteral" ? type.members : [];
};

const isComponent = (node: FunctionNode) =>
  node.type === "FunctionDeclaration" && node.id !== null && /^[A-Z]/.test(node.id.name);

const isProperty = (member: ESTree.TSSignature) => member.type === "TSPropertySignature";

const isAugmentation = (node: ESTree.TSInterfaceDeclaration) =>
  node.parent.type === "TSModuleBlock";

export const readonlyOptions = defineRule({
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      option: "Mark this field `readonly`. Only component props go without.",
      prop: "Write component props without `readonly`.",
    },
  },
  create(context) {
    const checkProps = (members: ReadonlyArray<ESTree.TSSignature>) => {
      for (const member of Array.filter(members, isProperty)) {
        if (member.readonly) {
          context.report({
            node: member,
            messageId: "prop",
            fix: (fixer) => fixer.removeRange([member.range[0], member.key.range[0]]),
          });
        }
      }
    };

    const checkOptions = (members: ReadonlyArray<ESTree.TSSignature>) => {
      for (const member of Array.filter(members, isProperty)) {
        if (!member.readonly) {
          context.report({
            node: member,
            messageId: "option",
            fix: (fixer) => fixer.insertTextBefore(member, "readonly "),
          });
        }
      }
    };

    const check = (node: FunctionNode) => {
      const members = Array.flatMap(node.params, optionsTypeOf);
      if (isComponent(node)) {
        checkProps(members);
      } else {
        checkOptions(members);
      }
    };

    return {
      FunctionDeclaration: check,
      FunctionExpression: check,
      ArrowFunctionExpression: check,
      TSInterfaceDeclaration(node) {
        if (isAugmentation(node)) {
          return;
        }

        if (node.id.name.endsWith("Props")) {
          checkProps(node.body.body);
        } else {
          checkOptions(node.body.body);
        }
      },
    };
  },
});
