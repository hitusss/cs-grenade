import { Link, useMatchRoute } from "@tanstack/react-router";
import { WaypointsIcon } from "lucide-react";

import { can } from "@cs-grenade/sync";

import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";

export function NavTactics() {
  const access = useAccess();
  const matchRoute = useMatchRoute();

  if (!can(access, "tactic.read")) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            tooltip="Tactics"
            isActive={globalThis.Boolean(matchRoute({ to: "/tactics", fuzzy: true }))}
            render={<Link to="/tactics" />}
          >
            <WaypointsIcon />
            <span>Tactics</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  );
}
