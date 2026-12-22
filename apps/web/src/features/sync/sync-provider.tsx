import type { ReactNode } from "react";

import { useZero, ZeroProvider } from "@rocicorp/zero/react";
import { Clock, Effect } from "effect";
import { useEffect, useMemo } from "react";

import { mutators, schema, type SyncContext } from "@cs-grenade/sync";

import { recordBrowserEvent } from "@/features/observability/browser";
import { connectionReporter } from "./connection-telemetry";

function ConnectionTelemetry() {
  const zero = useZero();
  useEffect(() => {
    const { state } = zero.connection;
    const observe = connectionReporter(recordBrowserEvent);
    const report = ({ name }: typeof state.current) =>
      observe(name, Effect.runSync(Clock.currentTimeMillis));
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
