import { useQuery, useZero } from "@rocicorp/zero/react";
import { Array, Option, Order } from "effect";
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
        ownerID: Option.fromNullishOr(instance?.ownerId),
        roles: Array.map(roles, (role) => ({ ...role, permissions: permissionsOf(role) })),
      }),
    [userID, instance?.ownerId, roles],
  );
  useResyncOnPermissionChange(access);

  return <AccessContext value={access}>{children}</AccessContext>;
}

const accessToken = (access: Access) =>
  Array.join(
    [
      access.isOwner ? "owner" : "member",
      globalThis.String(access.rank),
      ...Array.sort(access.permissions, Order.String),
    ],
    " ",
  );

export function useResyncOnPermissionChange(access: Access) {
  const zero = useZero();
  const token = accessToken(access);
  const previous = useRef(token);
  useEffect(() => {
    if (previous.current === token) {
      return;
    }

    previous.current = token;
    void zero.connection.connect({ auth: token });
  }, [token, zero]);
}

export function useAccess(): Access {
  const access = useContext(AccessContext);
  if (access === undefined) {
    throw new Error(
      "useAccess found no AccessProvider. Wrap the component that calls useAccess in AccessProvider.",
    );
  }

  return access;
}

export function useOwnerID(): Option.Option<string> {
  const [instance] = useQuery(queries.access.instance());
  return Option.fromNullishOr(instance?.ownerId);
}
