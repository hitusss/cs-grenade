import { useQuery, useZero } from "@rocicorp/zero/react";
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";

import { permissionsOf, queries, resolveAccess, type Access } from "@cs-grenade/sync";

const AccessContext = createContext<Access | undefined>(undefined);

export function AccessProvider({ userID, children }: { userID: string; children: ReactNode }) {
  const [instance] = useQuery(queries.access.instance());
  const [roles] = useQuery(queries.access.viewerRoles());
  const access = useMemo(
    () =>
      resolveAccess({
        userID,
        ownerID: instance?.ownerId,
        roles: roles.map((role) => ({ ...role, permissions: permissionsOf(role) })),
      }),
    [userID, instance?.ownerId, roles],
  );
  useResyncOnPermissionChange(access);
  return <AccessContext value={access}>{children}</AccessContext>;
}

function useResyncOnPermissionChange(access: Access) {
  const zero = useZero();
  const permissions = [...access.permissions].sort().join(" ");
  const previous = useRef(permissions);
  useEffect(() => {
    if (previous.current === permissions) return;
    previous.current = permissions;
    // While connected, this re-runs the queries on the server without reconnecting.
    void zero.connection.connect();
  }, [permissions, zero]);
}

export function useAccess(): Access {
  const access = useContext(AccessContext);
  if (access === undefined) throw new Error("useAccess must be used within an AccessProvider");
  return access;
}

export function useOwnerID(): string | undefined {
  const [instance] = useQuery(queries.access.instance());
  return instance?.ownerId;
}
