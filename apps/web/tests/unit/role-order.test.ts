import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { RoleId } from "@cs-grenade/contracts/access";

import { dropRole, moveRole } from "@/features/roles/role-order";

const captain = RoleId.make("captain");
const coach = RoleId.make("coach");
const player = RoleId.make("player");
const order = [captain, coach, player];

test("moving a Role swaps it with its neighbour", () => {
  expect(moveRole(order, { index: 1, by: -1 })).toEqual([coach, captain, player]);
  expect(moveRole(order, { index: 1, by: 1 })).toEqual([captain, player, coach]);
});

test("moving a Role past either end keeps every Role in its place", () => {
  expect(moveRole(order, { index: 0, by: -1 })).toEqual(order);
  expect(moveRole(order, { index: 2, by: 1 })).toEqual(order);
});

test("a dropped Role lands on the side of the target it was dropped on", () => {
  const dropOn = (edge: "top" | "bottom") =>
    dropRole(order, { dragged: player, target: captain, edge: Option.some(edge) });

  expect(dropOn("top")).toEqual(Option.some([player, captain, coach]));
  expect(dropOn("bottom")).toEqual(Option.some([captain, player, coach]));
});

test("a Role dropped where it already was changes nothing", () => {
  expect(dropRole(order, { dragged: captain, target: coach, edge: Option.some("top") })).toEqual(
    Option.none(),
  );
});

test("a Role dropped on one that was just deleted changes nothing", () => {
  expect(
    dropRole(order, {
      dragged: captain,
      target: RoleId.make("deleted"),
      edge: Option.some("top"),
    }),
  ).toEqual(Option.none());
});
