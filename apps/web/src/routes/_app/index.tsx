import { createFileRoute } from "@tanstack/react-router";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import { useEffect, useState } from "react";

import { SyncStatus } from "@/features/sync/sync-status";
import { ApiClient, runtime } from "@/lib/api";

export const Route = createFileRoute("/_app/")({
  staticData: { breadcrumb: { title: "Home" } },
  component: Home,
});

function Home() {
  const [status, setStatus] = useState("checking…");
  useEffect(() => {
    const abort = new AbortController();
    void ApiClient.use((api) => api.system.health()).pipe(
      Effect.matchCause({
        onSuccess: (health) => setStatus(health.status),
        onFailure: (cause) => {
          if (!Cause.hasInterruptsOnly(cause)) setStatus("unavailable");
        },
      }),
      (effect) => runtime.runPromiseExit(effect, { signal: abort.signal }),
    );
    return () => abort.abort();
  }, []);

  return (
    <>
      <h1 className="text-4xl font-bold">CS-Grenade</h1>
      <p className="mt-4 text-lg">API status: {status}</p>
      <p className="text-lg">
        Sync status: <SyncStatus />
      </p>
    </>
  );
}
