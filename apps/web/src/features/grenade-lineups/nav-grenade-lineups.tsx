import { Link, useMatchRoute } from "@tanstack/react-router";
import { CrosshairIcon } from "lucide-react";

import { can } from "@cs-grenade/sync";

import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";

export function NavGrenadeLineups() {
  const access = useAccess();
  const matchRoute = useMatchRoute();

  if (!can(access, "grenadeLineup.read")) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            tooltip="Grenade Lineups"
            isActive={globalThis.Boolean(matchRoute({ to: "/grenade-lineups", fuzzy: true }))}
            render={<Link to="/grenade-lineups" />}
          >
            <CrosshairIcon />
            <span>Grenade Lineups</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  );
}
