import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { storedTypeOf } from "../src/media-type.ts";
import { SvgProblem } from "../src/media.ts";
import { svgProblemOf } from "../src/svg-problem.ts";

const bytesOf = (text: string) => new TextEncoder().encode(text);

const svg = (content: string, attributes = 'width="10" height="10"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${attributes}>${content}</svg>`;

test.each([
  { name: "plain", text: svg("<path d='M0 0h9'/>") },
  { name: "sized in millimeters", text: svg("", 'width="10.5mm" height="1e1mm"') },
  { name: "with a byte order mark", text: `\uFEFF${svg("")}` },
  {
    name: "with an XML declaration, comment and public doctype",
    text: `<?xml version="1.0" encoding="UTF-8"?><!-- Export --><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${svg("")}`,
  },
  {
    name: "with links inside the file, embedded images and styles",
    text: svg(
      '<style>.a{fill:red}</style><path id="a"/><use xlink:href="#a"/><image href="data:image/png;base64,AA=="/>',
    ),
  },
])("an SVG $name is accepted", ({ text }) => {
  const bytes = bytesOf(text);

  expect(storedTypeOf(bytes)).toEqual(Option.some("image/svg+xml"));
  expect(svgProblemOf(bytes)).toEqual(Option.none());
});

const {
  NotUtf8,
  NotWellFormed,
  NotSvg,
  HasDoctypeDeclarations,
  HasScript,
  HasExternalLink,
  HasNoSize,
} = SvgProblem.cases;

test.each([
  { name: "a script", text: svg("<script>alert(1)</script>"), problem: HasScript },
  {
    name: "a prefixed script",
    text: svg('<s:script xmlns:s="http://www.w3.org/2000/svg"/>'),
    problem: HasScript,
  },
  { name: "an event handler", text: svg("", 'onload="alert(1)"'), problem: HasScript },
  { name: "embedded web content", text: svg("<foreignObject/>"), problem: HasScript },
  {
    name: "a script link hidden by a character reference",
    text: svg('<a href="java&#115;cript:alert(1)"/>'),
    problem: HasExternalLink,
  },
  {
    name: "an image from another site",
    text: svg('<image xlink:href="https://example.com/a.png"/>'),
    problem: HasExternalLink,
  },
  {
    name: "an external stylesheet",
    text: `<?xml-stylesheet href="a.css"?>${svg("")}`,
    problem: HasExternalLink,
  },
  {
    name: "event handlers added by its doctype",
    text: `<!DOCTYPE svg [<!ATTLIST svg onload CDATA "alert(1)">]>${svg("")}`,
    problem: HasDoctypeDeclarations,
  },
  { name: "only a view box", text: svg("", 'viewBox="0 0 1 1"'), problem: HasNoSize },
  { name: "a relative size", text: svg("", 'width="100%" height="100%"'), problem: HasNoSize },
  { name: "no height", text: svg("", 'width="10"'), problem: HasNoSize },
  { name: "a zero height", text: svg("", 'width="10" height="0"'), problem: HasNoSize },
  { name: "an unclosed element", text: svg("<path>"), problem: NotWellFormed },
  { name: "no SVG namespace", text: '<svg width="1" height="1"/>', problem: NotSvg },
  {
    name: "another encoding",
    text: `<?xml version="1.0" encoding="UTF-7"?>${svg("")}`,
    problem: NotUtf8,
  },
])("an SVG with $name is refused", ({ text, problem }) => {
  expect(svgProblemOf(bytesOf(text))).toEqual(Option.some(problem.make({})));
});

test("an SVG that isn't UTF-8 is refused", () => {
  const bytes = Uint8Array.from([...bytesOf(svg("")), 0xff]);

  expect(svgProblemOf(bytes)).toEqual(Option.some(NotUtf8.make({})));
});
