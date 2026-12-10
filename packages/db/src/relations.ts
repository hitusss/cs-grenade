import { defineRelations } from "drizzle-orm";

import * as schema from "./schema/index.ts";

export const relations = defineRelations(schema, (r) => ({
  user: {
    sessions: r.many.session({ from: r.user.id, to: r.session.userId }),
    accounts: r.many.account({ from: r.user.id, to: r.account.userId }),
    memberRoles: r.many.memberRole({ from: r.user.id, to: r.memberRole.userId }),
  },
  session: {
    user: r.one.user({ from: r.session.userId, to: r.user.id, optional: false }),
  },
  account: {
    user: r.one.user({ from: r.account.userId, to: r.user.id, optional: false }),
  },
  instance: {
    owner: r.one.user({ from: r.instance.ownerId, to: r.user.id, optional: false }),
  },
  role: {
    memberRoles: r.many.memberRole({ from: r.role.id, to: r.memberRole.roleId }),
    inviteRoles: r.many.inviteRole({ from: r.role.id, to: r.inviteRole.roleId }),
    rolePermissions: r.many.rolePermission({ from: r.role.id, to: r.rolePermission.roleId }),
  },
  rolePermission: {
    role: r.one.role({ from: r.rolePermission.roleId, to: r.role.id, optional: false }),
  },
  memberRole: {
    user: r.one.user({ from: r.memberRole.userId, to: r.user.id, optional: false }),
    role: r.one.role({ from: r.memberRole.roleId, to: r.role.id, optional: false }),
  },
  invite: {
    createdBy: r.one.user({ from: r.invite.createdById, to: r.user.id }),
    inviteRoles: r.many.inviteRole({ from: r.invite.id, to: r.inviteRole.inviteId }),
  },
  inviteRole: {
    invite: r.one.invite({ from: r.inviteRole.inviteId, to: r.invite.id, optional: false }),
    role: r.one.role({ from: r.inviteRole.roleId, to: r.role.id, optional: false }),
  },
  map: {
    radars: r.many.radar({ from: r.map.id, to: r.radar.mapId }),
  },
  radar: {
    map: r.one.map({ from: r.radar.mapId, to: r.map.id, optional: false }),
  },
}));
