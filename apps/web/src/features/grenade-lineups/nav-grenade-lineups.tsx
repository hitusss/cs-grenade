import { CrosshairIcon } from "lucide-react";

import { can } from "@cs-grenade/sync";

import { SidebarLink } from "@/components/sidebar-link";
import { SidebarGroup, SidebarMenu } from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";

export function NavGrenadeLineups() {
  const access = useAccess();

  if (!can(access, "grenadeLineup.read")) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarMenu>
        <SidebarLink to="/grenade-lineups" icon={CrosshairIcon} label="Grenade Lineups" />
      </SidebarMenu>
    </SidebarGroup>
  );
}
