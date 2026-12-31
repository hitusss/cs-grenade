import type { Permission } from "@cs-grenade/contracts/access";
import type { ReactNode } from "react";

import { Array } from "effect";

import { AccessProvider } from "@/features/access/access-provider";

export const accessResults = ({
  ownerId,
  permissions = [],
  rank = 1,
}: {
  readonly ownerId: string;
  readonly permissions?: ReadonlyArray<Permission>;
  readonly rank?: number;
}) => ({
  "access.instance": { ownerId },
  "access.viewerRoles": [
    {
      id: "viewer-role",
      rank,
      rolePermissions: Array.map(permissions, (permission) => ({ permission })),
    },
  ],
});

export function AsOwner({ children }: { children: ReactNode }) {
  return <AccessProvider userId="owner">{children}</AccessProvider>;
}
