import { Array } from "effect";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";

import { blankLines } from "../src/blank-lines.ts";
import { copyStyle } from "../src/copy-style.ts";
import { functionStyle } from "../src/function-style.ts";
import { noInlineYield } from "../src/no-inline-yield.ts";
import { noNestedTernary } from "../src/no-nested-ternary.ts";
import { noSwitch } from "../src/no-switch.ts";
import { qualifyNativeGlobals } from "../src/qualify-native-globals.ts";
import { readonlyOptions } from "../src/readonly-options.ts";
import { spanName } from "../src/span-name.ts";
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
    "<p>Its Drawings are deleted with it.</p>;",
    'const hint = "Send this link to the person you want to invite.";',
    'const hint = "Allow access to the clipboard.";',
    'const key = "map";',
    "const sql = `select id from map where id = ${id}`;",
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
    ...reported("glossaryTerm", [
      'const title = "Undo drawing";',
      "const message = `The Radar ${name} has drawings on it.`;",
      "<p>Pick a landing\n spot first.</p>;",
    ]),
    ...reported("couldNot", ['const message = "Couldn\'t load the Map. Try again.";']),
  ],
});

ruleTester.run("blank-lines", blankLines, {
  valid: [
    "import { a } from 'a';\nimport { b } from 'b';",
    "const a = 1;\nconst b = 2;",
    "const A = Struct({\n  b,\n});\ntype A = typeof A.Type;",
    "export const A = Struct({\n  b,\n});\nexport type A = typeof A.Type;",
    "const f = () => {\n  const a = b();\n\n  return a;\n};",
    "const f = () => {\n  const a = b({\n    c,\n  });\n  d(a);\n};",
    "const f = () => { a(); return b; };",
  ],
  invalid: [
    {
      code: "const a = {\n  b,\n};\nconst c = 1;",
      output: "const a = {\n  b,\n};\n\nconst c = 1;",
      errors: [{ messageId: "definition" }],
    },
    {
      code: "const a = 1; // One.\n// Two.\nconst b = {\n  c,\n};",
      output: "const a = 1; // One.\n\n// Two.\nconst b = {\n  c,\n};",
      errors: [{ messageId: "definition" }],
    },
    {
      code: "const f = () => {\n  const a = b();\n  return a;\n};",
      output: "const f = () => {\n  const a = b();\n\n  return a;\n};",
      errors: [{ messageId: "phase" }],
    },
    {
      code: "const f = () => {\n  if (a) {\n    b();\n  }\n  c();\n};",
      output: "const f = () => {\n  if (a) {\n    b();\n  }\n\n  c();\n};",
      errors: [{ messageId: "phase" }],
    },
  ],
});

ruleTester.run("function-style", functionStyle, {
  valid: [
    "const nameOf = (role) => role.name;",
    "function MapCard() { return <p />; }",
    "function useMap() { return useContext(MapContext); }",
    "function* ids() { yield 1; }",
    "const useful = () => true;",
  ],
  invalid: [
    ...reported("declaration", [
      "function nameOf(role) { return role.name; }",
      "export async function load() { await a(); }",
      "function MapCard() { function open() { a(); } return <p onClick={open} />; }",
    ]),
    ...reported("hook", ["const useMap = () => useContext(MapContext);"]),
  ],
});

ruleTester.run("readonly-options", readonlyOptions, {
  valid: [
    "const cropOf = (image: Image, { width }: { readonly width: number }) => width;",
    "function MapCard({ name }: { name: string }) { return <p>{name}</p>; }",
    "interface MapCardProps { name: string }",
    "interface Size { readonly width: number }",
    "declare module 'router' { interface Register { router: Router } }",
    "const sizeOf = ({ width }: Size) => width;",
  ],
  invalid: [
    {
      code: "const cropOf = ({ width }: { width: number }) => width;",
      output: "const cropOf = ({ width }: { readonly width: number }) => width;",
      errors: [{ messageId: "option" }],
    },
    {
      code: "function useMap({ id = 1 }: { id?: number } = {}) { return id; }",
      output: "function useMap({ id = 1 }: { readonly id?: number } = {}) { return id; }",
      errors: [{ messageId: "option" }],
    },
    {
      code: "function MapCard({ name }: { readonly name: string }) { return <p>{name}</p>; }",
      output: "function MapCard({ name }: { name: string }) { return <p>{name}</p>; }",
      errors: [{ messageId: "prop" }],
    },
    {
      code: "interface Size { width: number }",
      output: "interface Size { readonly width: number }",
      errors: [{ messageId: "option" }],
    },
    {
      code: "interface MapCardProps { readonly name: string }",
      output: "interface MapCardProps { name: string }",
      errors: [{ messageId: "prop" }],
    },
  ],
});

ruleTester.run("span-name", spanName, {
  valid: [
    'Effect.fn("Maps.saveRadars")(save);',
    "Effect.fn(operations.load)(load);",
    'Effect.withSpan("Maps.list", { kind: "server" });',
    "Effect.withSpan(operation);",
    'query("Maps.lookup", { schema, run });',
    'client.query("select 1");',
    "operation(name, run);",
  ],
  invalid: reported("pattern", [
    'Effect.fn("saveRadars")(save);',
    'Effect.fn("Media.convertToMp4")(convert);',
    "Effect.fn(`Maps.${name}`)(save);",
    'effect.pipe(Effect.withSpan("maps.list"));',
    'operation("Maps.save-radars", save);',
    'defineWorkflow("maps.create", { schema, body });',
  ]),
});
