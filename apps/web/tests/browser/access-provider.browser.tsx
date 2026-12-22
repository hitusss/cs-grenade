import type { Permission } from "@cs-grenade/contracts/access";
import type { Access } from "@cs-grenade/sync";
import type { Zero } from "@rocicorp/zero";

import { ZeroContext } from "@rocicorp/zero/react";
import { Array } from "effect";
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

const member = ({
  rank,
  permissions,
}: {
  readonly rank: number;
  readonly permissions: readonly Permission[];
}): Access => ({
  userID: "member",
  isOwner: false,
  rank,
  permissions: new globalThis.Set(permissions),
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

  render(member({ rank: 1, permissions: ["map.read"] }));
  expect(connect).not.toHaveBeenCalled();

  render(member({ rank: 1, permissions: ["map.read", "map.update"] }));
  expect(connect).toHaveBeenCalledTimes(1);

  render(member({ rank: 2, permissions: ["map.update", "map.read"] }));
  expect(connect).toHaveBeenCalledTimes(2);

  render(member({ rank: 2, permissions: ["map.read", "map.update"] }));
  const tokens = Array.map(connect.mock.calls, ([opts]) => opts?.auth);
  expect(tokens).toHaveLength(2);
  expect(new globalThis.Set(tokens).size).toBe(2);
  expect(Array.every(tokens, (token) => token !== undefined && token !== "")).toBe(true);
});
