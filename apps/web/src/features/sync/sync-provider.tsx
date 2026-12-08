import type { ReactNode } from "react";

import { ZeroProvider } from "@rocicorp/zero/react";

import { mutators, schema } from "@cs-grenade/sync";

export function SyncProvider({ userID, children }: { userID: string; children: ReactNode }) {
  return (
    <ZeroProvider
      userID={userID}
      context={{ userID }}
      cacheURL={`${window.location.origin}/api`}
      schema={schema}
      mutators={mutators}
    >
      {children}
    </ZeroProvider>
  );
}
