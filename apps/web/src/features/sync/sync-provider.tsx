import type { ReactNode } from "react";

import { useZero, ZeroProvider } from "@rocicorp/zero/react";
import { useEffect, useMemo } from "react";

import { mutators, schema, type SyncContext } from "@cs-grenade/sync";

import { recordBrowserEvent } from "@/features/observability/browser";

function ConnectionTelemetry() {
  const zero = useZero();
  useEffect(() => {
    const { state } = zero.connection;
    let previous: string | undefined;
    const report = ({ name }: typeof state.current) => {
      if (previous === name) return;
      previous = name;
      recordBrowserEvent({ type: "connection", state: name });
    };
    report(state.current);
    return state.subscribe(report);
  }, [zero]);
  return null;
}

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
      <ConnectionTelemetry />
      {children}
    </ZeroProvider>
  );
}
