import { drizzleZeroConfig } from "drizzle-zero";

import { relations } from "@cs-grenade/db/relations";
import * as tables from "@cs-grenade/db/schema";

const members = {
  user: {
    id: true,
    name: true,
    image: true,
    createdAt: true,
  },
  instance: {
    id: true,
    ownerId: true,
    updatedAt: true,
  },
} as const;

const roles = {
  role: {
    id: true,
    name: true,
    color: true,
    rank: true,
    updatedAt: true,
  },
  rolePermission: {
    roleId: true,
    permission: true,
  },
  memberRole: {
    userId: true,
    roleId: true,
    updatedAt: true,
  },
} as const;

const invites = {
  invite: {
    id: true,
    createdById: true,
    expiresAt: true,
    createdAt: true,
  },
  inviteRole: {
    inviteId: true,
    roleId: true,
  },
} as const;

const maps = {
  map: {
    id: true,
    name: true,
    logoMediaId: true,
    createdById: true,
    version: true,
    createdAt: true,
    updatedAt: true,
  },
} as const;

const media = {
  media: {
    id: true,
    kind: true,
    uploadedById: true,
    createdAt: true,
    attachedAt: true,
  },
} as const;

const radars = {
  radar: {
    id: true,
    mapId: true,
    name: true,
    imageMediaId: true,
    sortOrder: true,
    updatedAt: true,
  },
} as const;

const tactics = {
  tacticGrenadeLineup: { tacticId: true, grenadeLineupId: true },
  tactic: {
    side: true,
    createdById: true,
    id: true,
    mapId: true,
    name: true,
    description: true,
    drawings: true,
    version: true,
    createdAt: true,
    updatedAt: true,
  },
} as const;

const grenadeLineups = {
  landingSpot: {
    id: true,
    radarId: true,
    name: true,
    x: true,
    y: true,
    createdAt: true,
    updatedAt: true,
  },
  grenadeLineup: {
    id: true,
    landingSpotId: true,
    name: true,
    grenade: true,
    side: true,
    throwRadarId: true,
    throwX: true,
    throwY: true,
    mouseButton: true,
    jumpThrow: true,
    movement: true,
    otherMovement: true,
    airTime: true,
    description: true,
    videoMediaId: true,
    createdById: true,
    version: true,
    createdAt: true,
    updatedAt: true,
  },
  grenadeLineupImage: {
    mediaId: true,
    grenadeLineupId: true,
    sortOrder: true,
  },
} as const;

export default drizzleZeroConfig(
  { ...tables, relations },
  {
    tables: {
      ...members,
      ...roles,
      ...invites,
      ...maps,
      ...media,
      ...radars,
      ...tactics,
      ...grenadeLineups,
    },
  },
);
