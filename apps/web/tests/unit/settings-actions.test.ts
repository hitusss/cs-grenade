import { assert, expect, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Effect, Option, Schema } from "effect";

import { mutators, Rejection, resolveAccess } from "@cs-grenade/sync";

import {
  Confirmation,
  confirmMemberChange,
  memberActions,
} from "@/features/members/member-actions";
import { EditedRoleName, editRole, editsAfterSave } from "@/features/roles/role-edits";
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

const owner = resolveAccess({ userID: "owner", ownerID: Option.some("owner"), roles: [] });

it("excludes held Roles and never offers Ownership Transfer to the Owner", () => {
  const actions = memberActions(owner, {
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

it("Role edits only submit changed fields and validate trimmed names", () => {
  expect(editRole(role, { name: " Support ", color: Option.some("#ffffff") }).changes).toEqual({
    color: "#ffffff",
  });
  expect(Schema.is(EditedRoleName)(" ")).toBe(false);
});

it("a confirmed save clears only the Role edits it contained", () => {
  const saved = {
    name: "Coach",
    color: Option.some("#ffffff"),
    permissions: ["map.read", "tactic.read"],
  } as const;

  expect(editsAfterSave(saved, saved)).toEqual({});
  expect(editsAfterSave({ ...saved, permissions: ["tactic.read", "map.read"] }, saved)).toEqual({});
  expect(editsAfterSave({ ...saved, name: "Analyst" }, saved)).toEqual({ name: "Analyst" });
  expect(editsAfterSave({ color: Option.none() }, { name: "Coach" })).toEqual({
    color: Option.none(),
  });
});
