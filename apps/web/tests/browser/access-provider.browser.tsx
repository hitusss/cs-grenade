import type { Access } from "@cs-grenade/sync";
import type { Zero } from "@rocicorp/zero";

import { ZeroContext } from "@rocicorp/zero/react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { useResyncOnPermissionChange } from "@/features/access/access-provider";

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);
afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const member = (rank: number, ...permissions: Array<"map.read" | "map.update">): Access => ({
  userID: "member",
  isOwner: false,
  rank,
  permissions: new Set(permissions),
});

function Harness({ access }: { access: Access }) {
  useResyncOnPermissionChange(access);
  return null;
}

test("a change of Permissions or rank sends Zero new auth, so the server runs the queries again", async () => {
  const connect = vi.fn(async (_opts?: { auth: string }) => {});
  const zero = { connection: { connect } } as unknown as Zero;
  const render = (access: Access) =>
    flushSync(() =>
      root.render(
        <ZeroContext value={zero}>
          <Harness access={access} />
        </ZeroContext>,
      ),
    );

  render(member(1, "map.read"));
  expect(connect).not.toHaveBeenCalled();

  render(member(1, "map.read", "map.update"));
  expect(connect).toHaveBeenCalledTimes(1);

  render(member(2, "map.update", "map.read"));
  expect(connect).toHaveBeenCalledTimes(2);

  render(member(2, "map.read", "map.update"));
  const tokens = connect.mock.calls.map(([opts]) => opts?.auth);
  expect(tokens).toHaveLength(2);
  expect(new Set(tokens).size).toBe(2);
  expect(tokens.every((token) => token !== undefined && token !== "")).toBe(true);
});
