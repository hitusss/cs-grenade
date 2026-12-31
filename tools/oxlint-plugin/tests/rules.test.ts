import { Array } from "effect";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";

import { blankLineBeforeReturn } from "../src/blank-line-before-return.ts";
import { copyStyle } from "../src/copy-style.ts";
import { errorMessageWording } from "../src/error-message-wording.ts";
import { noAmbientTimeOrRandomness } from "../src/no-ambient-time-or-randomness.ts";
import { noInlineYield } from "../src/no-inline-yield.ts";
import { noNestedTernary } from "../src/no-nested-ternary.ts";
import { noSwitch } from "../src/no-switch.ts";
import { qualifyNativeGlobals } from "../src/qualify-native-globals.ts";
import { taggedErrorCarriesData } from "../src/tagged-error-carries-data.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "tsx" } } });

ruleTester.run("no-switch", noSwitch, {
  valid: ["if (a) { b(); }"],
  invalid: [{ code: "switch (a) { case 1: b(); }", errors: [{ messageId: "switch" }] }],
});

ruleTester.run("no-nested-ternary", noNestedTernary, {
  valid: ["const a = b ? 1 : 2;", "const a = [b ? 1 : 2, c ? 1 : 2];"],
  invalid: Array.map(
    [
      "const a = b ? (c ? 1 : 2) : 3;",
      "const a = b ? 1 : c ? 2 : 3;",
      "const a = (b ? c : d) ? 1 : 2;",
      "const a = b ? f(c ? 1 : 2) : 3;",
      "const a = b ? list.map((c) => (c ? 1 : 2)) : [];",
    ],
    (code) => ({ code, errors: [{ messageId: "nested" }] }),
  ),
});

ruleTester.run("no-inline-yield", noInlineYield, {
  valid: [
    "function* f() { const a = yield* b; }",
    "function* f() { return yield* b(c); }",
    "function* f() { if (yield* a) { b(); } }",
    "function* f() { const a = (yield* b) ? 1 : 2; }",
    "function* f() { const a = (yield* b)(c); }",
    "function* f() { a(yield b); }",
    "function* f() { const a = (yield* b).id; }",
    "function* f() { const a = `${yield* b}`; }",
    "function* f() { yield* (yield* a).pipe(b); }",
    "function* f() { a(function* () { yield* b; }); }",
  ],
  invalid: Array.map(
    [
      "function* f() { a(yield* b); }",
      "function* f() { new A(yield* b); }",
      "function* f() { a((yield* b) as C); }",
      "function* f() { a((yield* b)!); }",
      "function* f() { a(...(yield* b)); }",
      "function* f() { const a = [yield* b]; }",
      "function* f() { const a = { b: yield* b }; }",
      "function* f() { const a = b ? c : yield* d; }",
      "function* f() { a((yield* b).id); }",
      "function* f() { a((yield* b).c()); }",
      "function* f() { a(`${yield* b}`); }",
      "function* f() { a((yield* b) + 1); }",
      "function* f() { a((yield* b) ? 1 : 2); }",
    ],
    (code) => ({ code, errors: [{ messageId: "inline" }] }),
  ),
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
    {
      code: "function* f() {\n  yield* a; /* why\n  so */\n  return b;\n}",
      output: "function* f() {\n  yield* a; /* why\n  so */\n\n  return b;\n}",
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
    "import * as nodeCrypto from 'node:crypto'; nodeCrypto.createHash(a);",
    "const { parse } = Date;",
    "performance.now();",
    "Date[now]();",
  ],
  invalid: Array.map(
    [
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
      "import * as nodeCrypto from 'node:crypto'; nodeCrypto.randomUUID();",
      "import nodeCrypto from 'node:crypto'; nodeCrypto.randomInt(6);",
      "crypto.getRandomValues(bytes);",
      "Date['now']();",
      "const { now } = Date;",
      "const { random: roll } = Math;",
    ],
    (code) => ({ code, errors: [{ messageId: "ambient" }] }),
  ),
});

ruleTester.run("qualify-native-globals", qualifyNativeGlobals, {
  valid: [
    "import { Array } from 'effect'; Array.head(items);",
    "import { Schema as S } from 'effect';",
    "globalThis.Array.isArray(input);",
    "const a: globalThis.Record<string, number> = {};",
    "type Request = { id: string }; const a: Request = b;",
    "const a: ReadonlyArray<string> = [];",
    "new Date(0); new globalThis.Map();",
    "import type { Map } from './maps'; const a: Map = b;",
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
      code: "const a: Array<string> = [];",
      output: "const a: globalThis.Array<string> = [];",
      errors: [{ messageId: "unqualified" }],
    },
    {
      code: "new Map();",
      output: "new globalThis.Map();",
      errors: [{ messageId: "collection" }],
    },
    {
      code: "const a: Set<string> = b;",
      output: "const a: globalThis.Set<string> = b;",
      errors: [{ messageId: "collection" }],
    },
    ...Array.map(
      [
        "Effect.succeed(1);",
        "Option.none();",
        "Record.map(a, b);",
        "Array.map(a, b);",
        "const a: Option.Option<string> = b;",
      ],
      (code) => ({ code, output: null, errors: [{ messageId: "unqualified" }] }),
    ),
    {
      code: "import { Array as Arr } from 'effect';",
      errors: [{ messageId: "aliased" }],
    },
  ],
});

const reported = (messageId: string, codes: ReadonlyArray<string>) =>
  Array.map(codes, (code) => ({ code, errors: [{ messageId }] }));

ruleTester.run("tagged-error-carries-data", taggedErrorCarriesData, {
  valid: [
    'class A extends Schema.TaggedError<A>()("A", { cause: Schema.Defect() }) {}',
    'class A extends Data.TaggedError("A")<{ readonly id: string }> {}',
    'class A extends Service { get message() { return "x"; } }',
    "Effect.fail(new A({ id }));",
    "Effect.fail(Rejection.cases.MissingMap.make({}));",
    {
      code: 'class A extends Data.TaggedError("A") { override get message() { return "x"; } }',
      options: [{ printedByRunner: true }],
    },
  ],
  invalid: [
    ...reported("wordingField", [
      'class A extends Schema.TaggedError<A>()("A", { message: Schema.String }) {}',
      'class A extends Data.TaggedError("A")<{ readonly message: string }> {}',
      'class A extends Schema.TaggedError<A>()("A", { "message": Schema.String }) {}',
      'class A extends Schema.TaggedError<A>()("A", Schema.Struct({ message: Schema.String })) {}',
      'class A extends Data.TaggedError("A")<Readonly<{ message: string }>> {}',
    ]),
    ...reported("wordingMember", [
      'class A extends Data.TaggedError("A") { override get message() { return "x"; } }',
      'class A extends Schema.TaggedError<A>()("A", {}) { message = "x"; }',
    ]),
    ...reported("causeInData", ['class A extends Data.TaggedError("A")<{ cause: unknown }> {}']),
    {
      code: 'class A extends Data.TaggedError("A")<{ cause: unknown }> {}',
      options: [{ printedByRunner: true }],
      errors: [{ messageId: "causeInData" }],
    },
    ...reported("untaggedFailure", [
      'Effect.fail("text");',
      "Effect.fail(`a ${b}`);",
      "Effect.fail({ a });",
      'Effect.fail("text" as const);',
      "Effect.fail(undefined);",
    ]),
  ],
});

ruleTester.run("error-message-wording", errorMessageWording, {
  valid: [
    'submitFailed("The Map is gone. Refresh the list.");',
    "submitFailed(`A Map named ${name} already exists. Choose another name.`);",
    "const errorMessage = () => `Could not use this SVG because ${reason}`;",
    '<ContentState title="Could not verify this Invite" />;',
    '<p role="alert">{message}</p>;',
    'Effect.logInfo("Starting zero-cache");',
  ],
  invalid: [
    ...reported("searchable", ["submitFailed(`${prefix}: mismatch. Try again.`);"]),
    ...reported("wayForward", [
      'submitFailed("Invalid session request.");',
      'throw new Error("useSidebar must be used within a SidebarProvider.");',
      '<p role="alert">Erase a drawing before adding more.</p>;',
      'const saveMessage = () => (a ? "The Map was saved elsewhere." : b);',
      'const hint = "The Map could not be saved.";',
      '<p role={"alert"}>Erase a drawing before adding more.</p>;',
      'submitFailed("Could not read the file, e.g. a photo.");',
    ]),
    {
      code: 'submitFailed("Something went wrong");',
      errors: [{ messageId: "wayForward" }, { messageId: "vague" }],
    },
    ...reported("vague", ['submitFailed("Something went wrong. Try again.");']),
    ...reported("tone", [
      'submitFailed("Oops, the upload was too big. Try again.");',
      'submitFailed("You forgot the name. Enter a name.");',
      'submitFailed("The upload is too big 😅. Choose a smaller file.");',
    ]),
  ],
});

ruleTester.run("copy-style", copyStyle, {
  valid: [
    'const hint = "You can\'t view Maps.";',
    'const message = "Could not load the Map. Try again.";',
    "const check = sql`${table.movement} is not null`;",
    'const header = "-- Generated by a script. Do not edit.";',
    "<p>This can't be undone.</p>;",
  ],
  invalid: [
    ...reported("apostrophe", [
      'const hint = "You can’t view Maps.";',
      "const hint = `You can’t ${action}.`;",
      "<p>This can’t be undone.</p>;",
    ]),
    ...reported("contraction", [
      'const message = "The Map cannot be saved.";',
      "const message = `The Radar ${name} cannot be removed.`;",
      "<p>This link does\n not work.</p>;",
    ]),
  ],
});
