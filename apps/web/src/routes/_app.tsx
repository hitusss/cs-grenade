import { createFileRoute, Outlet } from "@tanstack/react-router";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AccessProvider } from "@/features/access/access-provider";
import { SessionGate } from "@/features/auth/session-gate";
import { AppSidebar } from "@/features/shell/app-sidebar";
import { SyncProvider } from "@/features/sync/sync-provider";

const AppSearch = Schema.Struct({
  signIn: Schema.optional(
    Schema.Literal("failed").pipe(Schema.catchDecoding(() => Effect.succeedNone)),
  ),
});

export const Route = createFileRoute("/_app")({
  validateSearch: Schema.toStandardSchemaV1(AppSearch),
  component: AppLayout,
});

function AppLayout() {
  const { signIn } = Route.useSearch();
  return (
    <SessionGate signInFailed={signIn === "failed"}>
      {(user) => (
        <SyncProvider userID={user.id}>
          <AccessProvider userID={user.id}>
            <SidebarProvider>
              <AppSidebar user={user} />
              <SidebarInset>
                <header className="flex h-16 shrink-0 items-center px-4">
                  <SidebarTrigger className="-ml-1" />
                </header>
                <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
                  <Outlet />
                </div>
              </SidebarInset>
            </SidebarProvider>
          </AccessProvider>
        </SyncProvider>
      )}
    </SessionGate>
  );
}
