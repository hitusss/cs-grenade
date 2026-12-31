import { WaypointsIcon } from "lucide-react";

import { can } from "@cs-grenade/sync";

import { SidebarLink } from "@/components/sidebar-link";
import { SidebarGroup, SidebarMenu } from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";

export function NavTactics() {
  const access = useAccess();

  if (!can(access, "tactic.read")) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarMenu>
        <SidebarLink to="/tactics" icon={WaypointsIcon} label="Tactics" />
      </SidebarMenu>
    </SidebarGroup>
  );
}
