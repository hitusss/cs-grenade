import { Array } from "effect";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";

import { copyStyle } from "../src/copy-style.ts";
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

ruleTester.run("qualify-native-globals", qualifyNativeGlobals, {
  valid: [
    "import { Array } from 'effect'; Array.head(items);",
    "import { Schema as S } from './schemas';",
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
    ...Array.map(
      ["import { Array as Arr } from 'effect';", "import { Schema as S } from 'effect';"],
      (code) => ({ code, errors: [{ messageId: "aliased" }] }),
    ),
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
