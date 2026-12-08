import type { User } from "better-auth";
import type { ComponentProps } from "react";

import { Link } from "@tanstack/react-router";

import logo from "@/assets/logo.svg?url&no-inline";
import {
  Sidebar,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { NavUser } from "@/features/auth/nav-user";
import { ModeToggle } from "@/features/theme/mode-toggle";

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
      <SidebarFooter className="mt-auto">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <NavUser user={user} />
          <ModeToggle />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
