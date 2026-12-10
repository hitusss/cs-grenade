import { drizzleZeroConfig } from "drizzle-zero";

import { relations } from "@cs-grenade/db/relations";
import * as tables from "@cs-grenade/db/schema";

export default drizzleZeroConfig(
  { ...tables, relations },
  {
    tables: {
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
    },
  },
);
