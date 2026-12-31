import type { User } from "better-auth";
import type { ComponentProps } from "react";

import { Link } from "@tanstack/react-router";

import logo from "@/assets/logo.svg?url&no-inline";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { NavUser } from "@/features/auth/nav-user";
import { NavGrenadeLineups } from "@/features/grenade-lineups/nav-grenade-lineups";
import { NavMaps } from "@/features/maps/nav-maps";
import { NavSettings } from "@/features/settings/nav-settings";
import { NavTactics } from "@/features/tactics/nav-tactics";
import { ModeToggle } from "@/features/theme/mode-toggle";
import { ServiceStatus } from "./service-status";

export function AppSidebar({ user, ...props }: ComponentProps<typeof Sidebar> & { user: User }) {
  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link to="/" search={{ signIn: undefined }} />}>
              <img src={logo} alt="" className="size-8 shrink-0" />
              <span className="truncate font-bold text-xl">CS-Grenade</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMaps />
        <NavGrenadeLineups />
        <NavTactics />
        <NavSettings />
      </SidebarContent>
      <SidebarFooter className="mt-auto">
        <ServiceStatus />
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <NavUser user={user} />
          <ModeToggle />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
