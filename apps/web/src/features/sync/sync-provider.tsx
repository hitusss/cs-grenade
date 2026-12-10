import type { ReactNode } from "react";

import { ZeroProvider } from "@rocicorp/zero/react";
import { useMemo } from "react";

import { mutators, schema, type SyncContext } from "@cs-grenade/sync";

export function SyncProvider({ userID, children }: { userID: string; children: ReactNode }) {
  const context = useMemo<SyncContext>(() => ({ location: "client", userID }), [userID]);
  return (
    <ZeroProvider
      userID={userID}
      context={context}
      cacheURL={`${window.location.origin}/api`}
      schema={schema}
      mutators={mutators}
    >
      {children}
    </ZeroProvider>
  );
}
