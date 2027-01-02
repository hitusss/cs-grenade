import type { Access } from "@cs-grenade/sync";
import type { ReactNode } from "react";

import { useQuery, useZero } from "@rocicorp/zero/react";
import { Array, Option, Order } from "effect";
import { createContext, useContext, useEffect, useMemo, useRef } from "react";

import { queries, resolveAccess, roleGrantOf } from "@cs-grenade/sync";

const AccessContext = createContext<Access | undefined>(undefined);

export function AccessProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [instance] = useQuery(queries.access.instance());
  const [roles] = useQuery(queries.access.viewerRoles());
  const access = useMemo(
    () =>
      resolveAccess({
        userId,
        ownerId: Option.fromNullishOr(instance?.ownerId),
        roles: Array.map(roles, roleGrantOf),
      }),
    [userId, instance?.ownerId, roles],
  );
  useResyncOnPermissionChange(access);

  return <AccessContext value={access}>{children}</AccessContext>;
}

const accessTokenOf = (access: Access) =>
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
  const token = accessTokenOf(access);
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

export function useOwnerId(): Option.Option<string> {
  const [instance] = useQuery(queries.access.instance());

  return Option.fromNullishOr(instance?.ownerId);
}
