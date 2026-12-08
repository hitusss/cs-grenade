import type { User } from "better-auth";

import { createFileRoute } from "@tanstack/react-router";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { useEffect, useState } from "react";

import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { SessionGate } from "@/features/auth/session-gate";
import { AppSidebar } from "@/features/shell/app-sidebar";
import { SyncProvider } from "@/features/sync/sync-provider";
import { SyncStatus } from "@/features/sync/sync-status";
import { ApiClient, runtime } from "@/lib/api";

const HomeSearch = Schema.Struct({
  signIn: Schema.optional(
    Schema.Literal("failed").pipe(Schema.catchDecoding(() => Effect.succeedNone)),
  ),
});

export const Route = createFileRoute("/")({
  validateSearch: Schema.toStandardSchemaV1(HomeSearch),
  component: Home,
});

function Home() {
  const { signIn } = Route.useSearch();
  return (
    <SessionGate signInFailed={signIn === "failed"}>
      {(user) => (
        <SyncProvider userID={user.id}>
          <App user={user} />
        </SyncProvider>
      )}
    </SessionGate>
  );
}

function App({ user }: { user: User }) {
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
    <SidebarProvider>
      <AppSidebar user={user} />
      <SidebarInset>
        <header className="flex h-16 shrink-0 items-center px-4">
          <SidebarTrigger className="-ml-1" />
        </header>
        <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
          <h1 className="text-4xl font-bold">CS-Grenade</h1>
          <p className="mt-4 text-lg">API status: {status}</p>
          <p className="text-lg">
            Sync status: <SyncStatus />
          </p>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
