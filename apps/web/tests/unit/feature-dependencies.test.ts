import { Array, HashSet, Option, pipe, Record } from "effect";
import { expect, test } from "vite-plus/test";

const modules = import.meta.glob<string>(["@/features/**/*.{ts,tsx}", "!**/*-page.tsx"], {
  eager: true,
  import: "default",
  query: "?raw",
});

const featureIn = (path: string) =>
  Option.fromNullishOr(/(?:^@|\/src)\/features\/([^/]+)\//.exec(path)?.[1]);

const importedFeatures = (source: string) =>
  Array.getSomes(
    Array.map(Array.fromIterable(source.matchAll(/from "([^"]+)"/g)), ([, path = ""]) =>
      featureIn(path),
    ),
  );

const dependencies = pipe(
  Record.toEntries(modules),
  Array.flatMap(([path, source]) =>
    Array.flatMap(Array.fromOption(featureIn(path)), (feature) =>
      Array.map(importedFeatures(source), (imported) => ({ feature, imported })),
    ),
  ),
  Array.filter(({ feature, imported }) => feature !== imported),
  Array.groupBy(({ feature }) => feature),
  Record.map((found) => Array.dedupe(Array.map(found, ({ imported }) => imported))),
);

const reachableFrom = (feature: string, seen = HashSet.empty<string>()): HashSet.HashSet<string> =>
  Array.reduce(dependencies[feature] ?? [], seen, (reached, imported) =>
    HashSet.has(reached, imported)
      ? reached
      : reachableFrom(imported, HashSet.add(reached, imported)),
  );

test("no feature imports itself through other features, except in a page", () => {
  const features = Record.keys(dependencies);
  expect(features).toContain("maps");

  expect(Array.filter(features, (feature) => HashSet.has(reachableFrom(feature), feature))).toEqual(
    [],
  );
});
