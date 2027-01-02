import type { Permission } from "@cs-grenade/contracts/access";
import type { InviteLifetime } from "@cs-grenade/contracts/invites";

import { createHash } from "node:crypto";
import { afterAll, beforeAll } from "@effect/vitest";
import { Effect } from "effect";

import { InviteSecretHash } from "@cs-grenade/contracts/invites";

import { mutators } from "../src/mutators.ts";
import { makeZero } from "./zero.ts";

export const secretHashOf = (inviteId: string) =>
  InviteSecretHash.make(createHash("sha256").update(`secret of ${inviteId}`).digest("hex"));

export const createInvite = ({
  id,
  lifetime = "1d",
  roleIds = [],
}: {
  readonly id: string;
  readonly lifetime?: InviteLifetime;
  readonly roleIds?: ReadonlyArray<string>;
}) => mutators.invites.create({ id, secretHash: secretHashOf(id), lifetime, roleIds });

export const makeZeroWithMembers = () => {
  const zero = makeZero();
  const { client, mutateAs } = zero;

  const memberWith = Effect.fnUntraced(function* (
    userId: string,
    {
      roleId,
      permissions,
    }: { readonly roleId: string; readonly permissions: ReadonlyArray<Permission> },
  ) {
    yield* mutateAs("owner", mutators.roles.create({ id: roleId, name: roleId }));
    yield* mutateAs(
      "owner",
      mutators.roles.update({ id: roleId, permissions: { added: permissions, removed: [] } }),
    );
    yield* mutateAs("owner", mutators.members.addRole({ userId, roleId }));
  });

  beforeAll(() =>
    Effect.gen(function* () {
      yield* Effect.promise(() =>
        client.exec(`
      insert into "user" (id, name, email) values
        ('owner', 'Owner', 'owner@test'), ('admin', 'Admin', 'admin@test'),
        ('mod', 'Mod', 'mod@test'), ('viewer', 'Viewer', 'viewer@test');
      insert into instance (owner_id) values ('owner');
      insert into role (id, name, rank) values ('everyone', '@everyone', 0);
    `),
      );
      yield* memberWith("admin", { roleId: "admins", permissions: ["administrator"] });
      yield* memberWith("mod", {
        roleId: "mods",
        permissions: ["member.update", "invite.create"],
      });
      yield* memberWith("viewer", {
        roleId: "viewers",
        permissions: ["member.read", "invite.read"],
      });
      yield* mutateAs("mod", createInvite({ id: "AAAAAAAAAAAAAAAAAAAAAA", roleIds: ["viewers"] }));
    }),
  );

  afterAll(() => client.close());

  return zero;
};
