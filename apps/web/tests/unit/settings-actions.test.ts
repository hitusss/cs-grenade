import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { mutators, resolveAccess } from "@cs-grenade/sync";

import { confirmMemberChange, memberActions } from "@/features/members/member-actions";
import { createRole, editRole } from "@/features/roles/role-actions";
import { runMutation } from "@/features/sync/mutation";

const role = {
  id: "support",
  name: "Support",
  color: null,
  rank: 1,
  createdAt: 0,
  updatedAt: 0,
  rolePermissions: [],
};
const owner = resolveAccess({ userID: "owner", ownerID: "owner", roles: [] });

it("excludes held Roles and never offers Ownership Transfer to the Owner", () => {
  const actions = memberActions(owner, "owner", { id: "owner", memberRoles: [{ role }] }, [role]);
  expect(actions.assignable).toEqual([]);
  expect(actions.removable).toBe(false);
  expect(actions.transferable).toBe(false);
});

it.effect(
  "an Ownership Transfer submits only the selected Member and returns the server rejection",
  () =>
    Effect.gen(function* () {
      const workflow = confirmMemberChange({ kind: "transfer", userId: "other", name: "Other" });
      const rejected = yield* Effect.flip(
        runMutation(workflow, (request) => {
          expect(request).toEqual(mutators.ownership.transfer({ userId: "other" }));
          return {
            client: Promise.resolve({ type: "success" }),
            server: Promise.resolve({
              type: "error",
              error: { type: "app", message: "Not allowed", details: undefined },
            }),
          };
        }),
      );
      expect(rejected).toMatchObject({ _tag: "MutationServerError", message: "Not allowed" });
    }),
);

it("Role edits only submit changed fields and validate trimmed names", () => {
  expect(editRole(role, { name: " Support ", color: "#ffffff" }).changes).toEqual({
    color: "#ffffff",
  });
  expect(editRole(role, { name: " " }).valid).toBe(false);
});

it.effect("a new Role is selected before server confirmation", () =>
  Effect.gen(function* () {
    let selected: string | undefined;
    const workflow = createRole((id) => {
      selected = id;
    });
    yield* runMutation(workflow, (request) => {
      expect(selected).toBeDefined();
      expect(request.args).toEqual({ id: selected, name: "new role" });
      return {
        client: Promise.resolve({ type: "success" }),
        server: Promise.resolve({ type: "success" }),
      };
    });
  }),
);

it.effect("a workflow defect preserves its cause without exposing it in the message", () =>
  Effect.gen(function* () {
    const cause = new Error("private link");
    const failure = yield* Effect.flip(
      runMutation(
        () => {
          throw cause;
        },
        () => {
          throw new Error("unexpected submission");
        },
      ),
    );
    expect(failure.cause).toBe(cause);
    expect(failure.message).not.toContain(cause.message);
  }),
);
