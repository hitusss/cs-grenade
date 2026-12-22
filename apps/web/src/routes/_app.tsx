import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Effect, Schema } from "effect";

import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AccessProvider } from "@/features/access/access-provider";
import { SessionGate } from "@/features/auth/session-gate";
import { PreloadMaps } from "@/features/maps/preload-maps";
import { AppBreadcrumb } from "@/features/shell/app-breadcrumb";
import { AppSidebar } from "@/features/shell/app-sidebar";
import { SyncProvider } from "@/features/sync/sync-provider";
import { PreloadTactics } from "@/features/tactics/preload-tactics";

const AppSearch = Schema.Struct({
  signIn: Schema.Literal("failed").pipe(
    Schema.catchDecoding(() => Effect.succeedNone),
    Schema.optional,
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
            <PreloadMaps />
            <PreloadTactics />
            <TooltipProvider>
              <SidebarProvider>
                <AppSidebar user={user} />
                <SidebarInset>
                  <header className="flex h-16 shrink-0 items-center gap-2 px-4">
                    <SidebarTrigger className="-ml-1" />
                    <Separator
                      orientation="vertical"
                      className="mr-2 data-vertical:h-4 data-vertical:self-center"
                    />
                    <AppBreadcrumb />
                  </header>
                  <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
                    <Outlet />
                  </div>
                </SidebarInset>
              </SidebarProvider>
            </TooltipProvider>
          </AccessProvider>
        </SyncProvider>
      )}
    </SessionGate>
  );
}
