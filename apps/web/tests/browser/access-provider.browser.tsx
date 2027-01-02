import type { Permission } from "@cs-grenade/contracts/access";
import type { Access } from "@cs-grenade/sync";

import { Array } from "effect";
import { flushSync } from "react-dom";
import { expect, test, vi } from "vite-plus/test";

import { useResyncOnPermissionChange } from "@/features/access/access-provider";
import { zero } from "./fake-zero";
import { createTestRoot } from "./test-root";

vi.mock("@rocicorp/zero/react", () => import("./fake-zero"));

const root = createTestRoot();

const member = ({
  rank,
  permissions,
}: {
  readonly rank: number;
  readonly permissions: ReadonlyArray<Permission>;
}): Access => ({
  userId: "member",
  isOwner: false,
  rank,
  permissions: new globalThis.Set(permissions),
});

function Harness({ access }: { access: Access }) {
  useResyncOnPermissionChange(access);

  return null;
}

test("a change of Permissions or rank sends Zero new auth, so the server runs the queries again", async () => {
  const { connect } = zero.connection;
  const render = (access: Access) => flushSync(() => root.render(<Harness access={access} />));

  render(member({ rank: 1, permissions: ["map.read"] }));
  expect(connect).not.toHaveBeenCalled();

  render(member({ rank: 1, permissions: ["map.read", "map.update"] }));
  expect(connect).toHaveBeenCalledTimes(1);

  render(member({ rank: 2, permissions: ["map.update", "map.read"] }));
  expect(connect).toHaveBeenCalledTimes(2);

  render(member({ rank: 2, permissions: ["map.read", "map.update"] }));
  const tokens = Array.map(connect.mock.calls, ([options]) => options?.auth);
  expect(tokens).toHaveLength(2);
  expect(new globalThis.Set(tokens).size).toBe(2);
  expect(Array.every(tokens, (token) => token !== undefined && token !== "")).toBe(true);
});
