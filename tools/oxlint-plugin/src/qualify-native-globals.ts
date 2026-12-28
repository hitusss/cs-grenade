import * as EffectExports from "effect";
import { defineRule } from "vite-plus/lint/plugins";

const effectExports = new Set(Object.keys(EffectExports));

const typeOnlyGlobals = [
  "Cache",
  "Console",
  "FileSystem",
  "Iterable",
  "Option",
  "Record",
  "Scheduler",
];
const nativeNames = new Set([...Object.getOwnPropertyNames(globalThis), ...typeOnlyGlobals]);

export const qualifyNativeGlobals = defineRule({
  meta: {
    type: "problem",
    fixable: "code",
    messages: {
      unqualified:
        "`{{name}}` names the Effect module. Write `globalThis.{{name}}` for the native one, or import `{{name}}` from effect.",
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
          const isDeclaredInFile = resolved !== null && resolved.defs.length > 0;
          if (isDeclaredInFile || !effectExports.has(identifier.name)) {
            continue;
          }

          const isShorthand = identifier.parent?.type === "Property" && identifier.parent.shorthand;
          context.report({
            node: identifier,
            messageId: "unqualified",
            data: { name: identifier.name },
            fix: (fixer) =>
              fixer.insertTextBefore(
                identifier,
                isShorthand ? `${identifier.name}: globalThis.` : "globalThis.",
              ),
          });
        }
      }
    },
  }),
});
