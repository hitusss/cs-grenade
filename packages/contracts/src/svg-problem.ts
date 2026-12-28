import type { SaxesAttributeNS, SaxesTagNS } from "saxes";

import { Array, Option, Record, Result } from "effect";
import { SaxesParser } from "saxes";

import { SvgProblem } from "./media.ts";

const svgNamespace = "http://www.w3.org/2000/svg";

const scriptableElements = ["script", "foreignobject", "iframe", "object", "embed", "handler"];

const absoluteLength = /^\s*\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px|pt|pc|mm|cm|in)?\s*$/i;

const isFixedLength = (attribute: SaxesAttributeNS | undefined) =>
  attribute !== undefined &&
  absoluteLength.test(attribute.value) &&
  globalThis.Number.parseFloat(attribute.value) > 0;

const isEventHandler = ({ prefix, local }: SaxesAttributeNS) => prefix === "" && /^on/i.test(local);

const isExternalLink = ({ local, value }: SaxesAttributeNS) =>
  local.toLowerCase() === "href" && !/^\s*(?:$|#|data:image\/)/i.test(value);

const elementProblemOf = (tag: SaxesTagNS): Option.Option<SvgProblem> => {
  const attributes = Record.values(tag.attributes);
  if (
    Array.contains(scriptableElements, tag.local.toLowerCase()) ||
    Array.some(attributes, isEventHandler)
  ) {
    return Option.some(SvgProblem.cases.HasScript.make({}));
  }

  return Array.some(attributes, isExternalLink)
    ? Option.some(SvgProblem.cases.HasExternalLink.make({}))
    : Option.none();
};

const rootProblemOf = ({ local, uri, attributes }: SaxesTagNS): Option.Option<SvgProblem> => {
  if (local !== "svg" || uri !== svgNamespace) {
    return Option.some(SvgProblem.cases.NotSvg.make({}));
  }

  return isFixedLength(attributes["width"]) && isFixedLength(attributes["height"])
    ? Option.none()
    : Option.some(SvgProblem.cases.HasNoSize.make({}));
};

const textOf = (bytes: Uint8Array) =>
  Result.try({
    try: () => new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes),
    catch: () => SvgProblem.cases.NotUtf8.make({}),
  });

const firstProblemOf = (text: string): Option.Option<SvgProblem> => {
  let firstProblem = Option.none<SvgProblem>();
  let rootSeen = false;
  const report = (problem: Option.Option<SvgProblem>) => {
    firstProblem = Option.orElse(firstProblem, () => problem);
  };

  const parser = new SaxesParser({ xmlns: true, position: false });
  parser.on("xmldecl", ({ encoding }) => {
    if (encoding !== undefined && encoding.toLowerCase() !== "utf-8") {
      report(Option.some(SvgProblem.cases.NotUtf8.make({})));
    }
  });
  parser.on("doctype", (doctype) => {
    if (doctype.includes("[")) {
      report(Option.some(SvgProblem.cases.HasDoctypeDeclarations.make({})));
    }
  });
  parser.on("processinginstruction", ({ target }) => {
    if (target.toLowerCase() === "xml-stylesheet") {
      report(Option.some(SvgProblem.cases.HasExternalLink.make({})));
    }
  });
  parser.on("opentag", (tag) => {
    report(elementProblemOf(tag));
    if (!rootSeen) {
      report(rootProblemOf(tag));
      rootSeen = true;
    }
  });
  parser.on("error", () => {
    report(Option.some(SvgProblem.cases.NotWellFormed.make({})));
  });

  parser.write(text).close();

  return firstProblem;
};

export const svgProblemOf = (bytes: Uint8Array): Option.Option<SvgProblem> =>
  Result.match(textOf(bytes), {
    onFailure: Option.some,
    onSuccess: firstProblemOf,
  });
