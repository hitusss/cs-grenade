import type { Permission } from "@cs-grenade/contracts/access";

import { Option } from "effect";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { resolveAccess } from "@cs-grenade/sync";

import { PreloadComponents } from "@/features/preloading/preload-components";

const shown = vi.hoisted(() => ({
  permissions: [] as string[],
  savesData: false,
  preloaded: [] as string[],
}));

vi.mock("@/components/markdown/markdown", () => ({
  preloadMarkdownView: () => shown.preloaded.push("Markdown view"),
  preloadMarkdownEditor: () => shown.preloaded.push("Markdown editor"),
}));

vi.mock("@/features/drawing/drawing-overlay", () => ({
  preloadDrawingOverlay: () => shown.preloaded.push("drawings"),
}));

vi.mock("@/features/maps/map-view", () => ({
  preloadMapCanvas: () => shown.preloaded.push("Map"),
}));

vi.mock("@/features/media/save-data", () => ({
  savesData: () => shown.savesData,
}));

vi.mock("@/features/access/access-provider", () => ({
  useAccess: () =>
    resolveAccess({
      userID: "viewer",
      ownerID: Option.some("owner"),
      roles: [{ id: "role", rank: 1, permissions: shown.permissions as Permission[] }],
    }),
}));

let root = createRoot(document.createElement("div"));

afterEach(() => {
  root.unmount();
  root = createRoot(document.createElement("div"));
});

const preloadedFor = (permissions: Permission[], { savesData = false } = {}) => {
  Object.assign(shown, { permissions, savesData, preloaded: [] });
  flushSync(() => root.render(<PreloadComponents />));

  return shown.preloaded;
};

test.each<[Permission, string[]]>([
  ["member.read", []],
  ["map.read", ["Map"]],
  ["grenadeLineup.read", ["Map", "Markdown view"]],
  ["grenadeLineup.create", ["Map", "Markdown view", "Markdown editor"]],
  ["tactic.read", ["Map", "drawings", "Markdown view"]],
  ["tactic.update", ["Map", "drawings", "Markdown view", "Markdown editor"]],
])("a Member with %s preloads only the components they can use", (permission, components) => {
  expect(preloadedFor([permission])).toEqual(components);
});

test("save-data leaves Markdown to load when it is shown", () => {
  expect(preloadedFor(["tactic.update"], { savesData: true })).toEqual(["Map", "drawings"]);
});
