import { defineRelations, type RelationsBuilder, type ExtractTablesFromSchema } from "drizzle-orm";

import * as schema from "./schema/index.ts";

type Builder = RelationsBuilder<ExtractTablesFromSchema<typeof schema>>;

const authRelations = (r: Builder) => ({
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
});

const accessRelations = (r: Builder) => ({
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
});

const tacticRelations = (r: Builder) => ({
  tactic: {
    map: r.one.map({ from: r.tactic.mapId, to: r.map.id, optional: false }),
    links: r.many.tacticGrenadeLineup({ from: r.tactic.id, to: r.tacticGrenadeLineup.tacticId }),
  },
});

const mapRelations = (r: Builder) => ({
  map: {
    radars: r.many.radar({ from: r.map.id, to: r.radar.mapId }),
  },
  radar: {
    map: r.one.map({ from: r.radar.mapId, to: r.map.id, optional: false }),
    landingSpots: r.many.landingSpot({ from: r.radar.id, to: r.landingSpot.radarId }),
    throwingGrenadeLineups: r.many.grenadeLineup({
      from: r.radar.id,
      to: r.grenadeLineup.throwRadarId,
    }),
  },
});

const grenadeLineupRelations = (r: Builder) => ({
  landingSpot: {
    radar: r.one.radar({ from: r.landingSpot.radarId, to: r.radar.id, optional: false }),
    grenadeLineups: r.many.grenadeLineup({
      from: r.landingSpot.id,
      to: r.grenadeLineup.landingSpotId,
    }),
  },
  grenadeLineup: {
    landingSpot: r.one.landingSpot({
      from: r.grenadeLineup.landingSpotId,
      to: r.landingSpot.id,
      optional: false,
    }),
    throwRadar: r.one.radar({
      from: r.grenadeLineup.throwRadarId,
      to: r.radar.id,
      optional: false,
    }),
    images: r.many.grenadeLineupImage({
      from: r.grenadeLineup.id,
      to: r.grenadeLineupImage.grenadeLineupId,
    }),
    createdBy: r.one.user({ from: r.grenadeLineup.createdById, to: r.user.id }),
  },
  grenadeLineupImage: {
    grenadeLineup: r.one.grenadeLineup({
      from: r.grenadeLineupImage.grenadeLineupId,
      to: r.grenadeLineup.id,
      optional: false,
    }),
  },
});

export const relations = defineRelations(schema, (r) => ({
  ...authRelations(r),
  ...accessRelations(r),
  ...tacticRelations(r),
  ...mapRelations(r),
  ...grenadeLineupRelations(r),
}));
