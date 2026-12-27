import { Zero } from "@rocicorp/zero";
import { Array } from "effect";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { schema } from "@cs-grenade/sync";

import { useForgetSyncedData } from "@/features/sync/use-forget-synced-data";

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);

afterEach(() => {
  root.unmount();
  root = createRoot(container);
  vi.restoreAllMocks();
});

function Harness({ signedOut }: { signedOut: boolean }) {
  useForgetSyncedData({ signedOut });
  return null;
}

const databasesOf = async (userID: string) => {
  const databases = await indexedDB.databases();

  return Array.filter(databases, ({ name }) => name?.includes(userID) ?? false);
};

test("once signed out, every Member's synced data is removed, even while it is still open", async () => {
  const closed = new Zero({ userID: "member-closed", schema, cacheURL: null });
  const open = new Zero({ userID: "member-open", schema, cacheURL: null });
  await expect.poll(() => databasesOf("member-closed")).not.toHaveLength(0);
  await expect.poll(() => databasesOf("member-open")).not.toHaveLength(0);
  await closed.close();

  root.render(<Harness signedOut />);
  await expect.poll(() => databasesOf("member-")).toHaveLength(0);

  await open.close();
});

test("a failed removal leaves a warning in the console", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(indexedDB, "open").mockImplementation(() => {
    throw new Error("storage unavailable");
  });

  root.render(<Harness signedOut />);
  await expect
    .poll(() => JSON.stringify(log.mock.calls))
    .toContain("Synced data could not be removed from this browser.");
});
