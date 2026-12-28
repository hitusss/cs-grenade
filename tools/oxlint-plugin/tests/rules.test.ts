import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";

import { blankLineBeforeReturn } from "../src/blank-line-before-return.ts";
import { noAmbientTimeOrRandomness } from "../src/no-ambient-time-or-randomness.ts";
import { noInlineYield } from "../src/no-inline-yield.ts";
import { noNestedTernary } from "../src/no-nested-ternary.ts";
import { noSwitch } from "../src/no-switch.ts";
import { qualifyNativeGlobals } from "../src/qualify-native-globals.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

ruleTester.run("no-switch", noSwitch, {
  valid: ["if (a) { b(); }"],
  invalid: [{ code: "switch (a) { case 1: b(); }", errors: [{ messageId: "switch" }] }],
});

ruleTester.run("no-nested-ternary", noNestedTernary, {
  valid: ["const a = b ? 1 : 2;", "const a = [b ? 1 : 2, c ? 1 : 2];"],
  invalid: [
    "const a = b ? (c ? 1 : 2) : 3;",
    "const a = b ? 1 : c ? 2 : 3;",
    "const a = (b ? c : d) ? 1 : 2;",
    "const a = b ? f(c ? 1 : 2) : 3;",
    "const a = b ? list.map((c) => (c ? 1 : 2)) : [];",
  ].map((code) => ({ code, errors: [{ messageId: "nested" }] })),
});

ruleTester.run("no-inline-yield", noInlineYield, {
  valid: [
    "function* f() { const a = yield* b; }",
    "function* f() { return yield* b(c); }",
    "function* f() { if (yield* a) { b(); } }",
    "function* f() { const a = (yield* b) ? 1 : 2; }",
    "function* f() { const a = (yield* b)(c); }",
    "function* f() { a(yield b); }",
  ],
  invalid: [
    "function* f() { a(yield* b); }",
    "function* f() { new A(yield* b); }",
    "function* f() { a((yield* b) as C); }",
    "function* f() { a((yield* b)!); }",
    "function* f() { a(...(yield* b)); }",
    "function* f() { const a = [yield* b]; }",
    "function* f() { const a = { b: yield* b }; }",
    "function* f() { const a = b ? c : yield* d; }",
  ].map((code) => ({ code, errors: [{ messageId: "inline" }] })),
});

ruleTester.run("blank-line-before-return", blankLineBeforeReturn, {
  valid: [
    "function* f() {\n  const a = yield* b;\n\n  return a;\n}",
    "function* f() {\n  const a = yield* b;\n\n  const c = a + 1;\n  return c;\n}",
    "function* f() {\n  yield* a;\n  return yield* b;\n}",
    "function* f() {\n  yield* a;\n  return;\n}",
    "function* f() {\n  const a = 1;\n  return a;\n}",
    "function* f() {\n  const a = yield* b;\n  if (a) {\n    return 1;\n  }\n}",
    "function f() {\n  const g = function* () { yield* a; };\n  return g;\n}",
  ],
  invalid: [
    {
      code: "function* f() {\n  const a = yield* b;\n  return a;\n}",
      output: "function* f() {\n  const a = yield* b;\n\n  return a;\n}",
      errors: [{ messageId: "missing" }],
    },
    {
      code: "function* f() {\n  const a = yield* b;\n  const c = a + 1;\n  return c;\n}",
      output: "function* f() {\n  const a = yield* b;\n  const c = a + 1;\n\n  return c;\n}",
      errors: [{ messageId: "missing" }],
    },
    {
      code: "function* f() {\n  if (a) {\n    yield* b;\n  }\n  return a;\n}",
      output: "function* f() {\n  if (a) {\n    yield* b;\n  }\n\n  return a;\n}",
      errors: [{ messageId: "missing" }],
    },
    {
      code: "function* f() {\n  yield* a; // why\n  return b;\n}",
      output: "function* f() {\n  yield* a; // why\n\n  return b;\n}",
      errors: [{ messageId: "missing" }],
    },
  ],
});

ruleTester.run("no-ambient-time-or-randomness", noAmbientTimeOrRandomness, {
  valid: [
    "new Date(timestamp);",
    "Date.parse(text);",
    "crypto.subtle.digest(a, b);",
    "import { createHash } from 'node:crypto';",
  ],
  invalid: [
    "new Date();",
    "new globalThis.Date();",
    "Date();",
    "Date.now();",
    "globalThis.Date.now();",
    "const now = Date.now;",
    "Math.random();",
    "crypto.randomUUID();",
    "globalThis.crypto.randomUUID();",
    "crypto.randomBytes(16);",
    "import { randomUUID } from 'node:crypto';",
  ].map((code) => ({ code, errors: [{ messageId: "ambient" }] })),
});

ruleTester.run("qualify-native-globals", qualifyNativeGlobals, {
  valid: [
    "import { Array } from 'effect'; Array.head(items);",
    "import { Schema as S } from 'effect';",
    "globalThis.Array.isArray(input);",
    "const a: globalThis.Record<string, number> = {};",
    "type Request = { id: string }; const a: Request = b;",
    "const a: ReadonlyArray<string> = [];",
    "new Date(0); new Map();",
  ],
  invalid: [
    {
      code: "Array.isArray(input);",
      output: "globalThis.Array.isArray(input);",
      errors: [{ messageId: "unqualified" }],
    },
    {
      code: "const a: Record<string, number> = {};",
      output: "const a: globalThis.Record<string, number> = {};",
      errors: [{ messageId: "unqualified" }],
    },
    {
      code: "const a = { Request };",
      output: "const a = { Request: globalThis.Request };",
      errors: [{ messageId: "unqualified" }],
    },
    {
      code: "import { Array as Arr } from 'effect';",
      errors: [{ messageId: "aliased" }],
    },
  ],
});
