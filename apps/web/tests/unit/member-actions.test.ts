import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Effect, Option } from "effect";
import { expect, test } from "vite-plus/test";

import { mutators, Rejection, resolveAccess } from "@cs-grenade/sync";

import {
  Confirmation,
  confirmMemberChange,
  memberActionsOf,
} from "@/features/members/member-actions";
import { MutationServerError, runMutation } from "@/features/sync/mutation";

const role = {
  id: "support",
  name: "Support",
  color: null,
  rank: 1,
  createdAt: 0,
  updatedAt: 0,
  rolePermissions: [],
};

const owner = resolveAccess({ userId: "owner", ownerId: Option.some("owner"), roles: [] });

test("excludes held Roles and never offers Ownership Transfer to the Owner", () => {
  const actions = memberActionsOf(owner, {
    ownerId: Option.some("owner"),
    member: { id: "owner", memberRoles: [{ role }] },
    roles: [role],
  });
  expect(actions.assignable).toEqual([]);
  expect(actions.canRemoveMember).toBe(false);
  expect(actions.canTransferOwnership).toBe(false);
});

it.effect(
  "an Ownership Transfer submits only the selected Member and returns the server rejection",
  () =>
    Effect.gen(function* () {
      const workflow = confirmMemberChange(
        Confirmation.cases.Transfer.make({ userId: "other", name: "Other" }),
      );
      const reason = Rejection.cases.OwnershipRequired.make({ userId: "owner" });
      const cause = { type: "app", message: "", details: reason } as const;
      const rejected = yield* Effect.flip(
        runMutation(workflow, (request) => {
          assert.deepStrictEqual<unknown>(
            request,
            mutators.ownership.transfer({ userId: "other" }),
          );
          return {
            client: Promise.resolve({ type: "success" }),
            server: Promise.resolve({
              type: "error",
              error: cause,
            }),
          };
        }),
      );
      deepStrictEqual(rejected, new MutationServerError({ reason: Option.some(reason), cause }));
    }),
);
