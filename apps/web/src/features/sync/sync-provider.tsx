import type { SyncContext } from "@cs-grenade/sync";
import type { ReactNode } from "react";

import { useZero, ZeroProvider } from "@rocicorp/zero/react";
import { Clock, Effect } from "effect";
import { useEffect, useMemo } from "react";

import { mutators, schema } from "@cs-grenade/sync";

import { recordBrowserEvent, reportOnLeaving } from "@/features/observability/browser";
import { connectionReporter } from "./connection-telemetry";

function ConnectionTelemetry() {
  const zero = useZero();
  useEffect(() => {
    const { state } = zero.connection;
    const now = () => Effect.runSync(Clock.currentTimeMillis);
    const isVisible = () => document.visibilityState === "visible";
    const reporter = connectionReporter({ record: recordBrowserEvent, visible: isVisible() });
    const reportStatus = ({ name }: typeof state.current) => reporter.changeStatus(name, now());
    const reportVisibility = () => reporter.changeVisibility(isVisible(), now());

    reportStatus(state.current);
    const unsubscribe = state.subscribe(reportStatus);
    document.addEventListener("visibilitychange", reportVisibility);
    const stopReporting = reportOnLeaving(() => reporter.leavePage(now()));

    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", reportVisibility);
      stopReporting();
    };
  }, [zero]);

  return null;
}

export function SyncProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const context = useMemo<SyncContext>(() => ({ location: "client", userId }), [userId]);

  return (
    <ZeroProvider
      userID={userId}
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
