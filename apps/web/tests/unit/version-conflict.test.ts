import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { Rejection, rejectionMessage } from "@cs-grenade/sync";

import { versionConflictOf } from "@/features/sync/version-conflict";

const stale = Rejection.cases.StaleMap.make({ mapId: "nuke" });
const deleted = "This Map was deleted.";

test("content at the version the Member started from has no conflict", () => {
  expect(
    versionConflictOf(2, {
      latest: Option.some({ version: 2 }),
      isComplete: true,
      deleted,
      stale,
    }),
  ).toEqual(Option.none());
});

test("content at any other version is stale, even before loading completes", () => {
  expect(
    versionConflictOf(2, {
      latest: Option.some({ version: 3 }),
      isComplete: false,
      deleted,
      stale,
    }),
  ).toEqual(Option.some(rejectionMessage(stale)));
});

test("missing content counts as deleted only once loading completes", () => {
  const missing = { latest: Option.none(), deleted, stale };

  expect(versionConflictOf(2, { ...missing, isComplete: false })).toEqual(Option.none());
  expect(versionConflictOf(2, { ...missing, isComplete: true })).toEqual(Option.some(deleted));
});
