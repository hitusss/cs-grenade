import { useQuery } from "@rocicorp/zero/react";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { MapIcon } from "lucide-react";

import { can, queries } from "@cs-grenade/sync";

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";
import { MapLogo } from "./map-logo";

/** Every Map, for Members who can view Maps. */
export function NavMaps() {
  const access = useAccess();
  const matchRoute = useMatchRoute();
  const [maps] = useQuery(queries.maps.list());

  if (!can(access, "map.read")) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Maps</SidebarGroupLabel>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            isActive={Boolean(matchRoute({ to: "/maps" }))}
            render={<Link to="/maps" />}
          >
            <MapIcon />
            <span>All Maps</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
        {maps.map((map) => (
          <SidebarMenuItem key={map.id}>
            <SidebarMenuButton
              isActive={Boolean(matchRoute({ to: "/maps/$mapId", params: { mapId: map.id } }))}
              render={<Link to="/maps/$mapId" params={{ mapId: map.id }} />}
            >
              <MapLogo mediaId={map.logoMediaId} className="size-4 rounded-sm" />
              <span>{map.name}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
