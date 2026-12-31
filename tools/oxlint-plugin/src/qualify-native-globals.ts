import type { ESTree } from "vite-plus/lint/plugins";

import * as EffectExports from "effect";
import { Array, Record } from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const effectExports = new globalThis.Set<string>(Record.keys(EffectExports));

const nativeCollections = ["Set", "Map"];

const runtimeGlobals = new globalThis.Map(
  Array.map(
    Record.toEntries(Object.getOwnPropertyDescriptors(globalThis)),
    ([name, { value }]) => [name, value] as const,
  ),
);
const nativeTypes = new globalThis.Set([
  ...runtimeGlobals.keys(),
  "Cache",
  "Console",
  "FileSystem",
  "Iterable",
  "Record",
  "Scheduler",
]);
const nativeNames = new globalThis.Set([...nativeTypes, "Option"]);

const isNativeValue = (node: ESTree.Node, name: string) => {
  if (!runtimeGlobals.has(name)) {
    return false;
  }

  const { parent } = node;
  const native: unknown = runtimeGlobals.get(name);
  return (
    parent?.type !== "MemberExpression" ||
    parent.object !== node ||
    parent.computed ||
    parent.property.type !== "Identifier" ||
    typeof native !== "function" ||
    parent.property.name in native
  );
};

const isTypeName = ({ parent }: ESTree.Node) =>
  parent?.type === "TSTypeReference" ||
  parent?.type === "TSInterfaceHeritage" ||
  parent?.type === "TSClassImplements";

const isNative = (node: ESTree.Node, name: string) =>
  isTypeName(node)
    ? nativeTypes.has(name)
    : node.parent?.type !== "TSQualifiedName" && isNativeValue(node, name);

export const qualifyNativeGlobals = defineRule({
  meta: {
    type: "problem",
    fixable: "code",
    messages: {
      unqualified:
        "`{{name}}` names the Effect module. Write `globalThis.{{name}}` for the native one, or import `{{name}}` from effect.",
      collection: "Write `globalThis.{{name}}` for the native collection.",
      aliased: "Import `{{name}}` from effect under its own name.",
    },
  },
  create: (context) => ({
    ImportSpecifier(node) {
      if (
        node.parent.type === "ImportDeclaration" &&
        node.parent.source.value === "effect" &&
        node.imported.type === "Identifier" &&
        node.imported.name !== node.local.name &&
        nativeNames.has(node.imported.name)
      ) {
        context.report({ node, messageId: "aliased", data: { name: node.imported.name } });
      }
    },
    "Program:exit"() {
      for (const scope of context.sourceCode.scopeManager.scopes) {
        for (const { identifier, resolved } of scope.references) {
          const isDeclaredInFile = resolved !== null && Array.isArrayNonEmpty(resolved.defs);
          const isCollection = Array.contains(nativeCollections, identifier.name);
          if (isDeclaredInFile || !(isCollection || effectExports.has(identifier.name))) {
            continue;
          }

          const isShorthand = identifier.parent?.type === "Property" && identifier.parent.shorthand;
          const qualifier = isShorthand ? `${identifier.name}: globalThis.` : "globalThis.";
          context.report({
            node: identifier,
            messageId: isCollection ? "collection" : "unqualified",
            data: { name: identifier.name },
            fix: (fixer) =>
              isNative(identifier, identifier.name)
                ? fixer.insertTextBefore(identifier, qualifier)
                : null,
          });
        }
      }
    },
  }),
});
