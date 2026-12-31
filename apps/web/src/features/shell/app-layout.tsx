import { Outlet } from "@tanstack/react-router";

import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AccessProvider } from "@/features/access/access-provider";
import { SessionGate } from "@/features/auth/session-gate";
import { Preload } from "@/features/preloading/preload";
import { SyncProvider } from "@/features/sync/sync-provider";
import { AppBreadcrumb } from "./app-breadcrumb";
import { AppSidebar } from "./app-sidebar";

export function AppLayout({ signInFailed }: { signInFailed: boolean }) {
  return (
    <SessionGate signInFailed={signInFailed}>
      {(user) => (
        <SyncProvider userId={user.id}>
          <AccessProvider userId={user.id}>
            <Preload />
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
