import { useQuery } from "@rocicorp/zero/react";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { Array } from "effect";
import { ChevronRightIcon, MapIcon } from "lucide-react";

import { can, queries } from "@cs-grenade/sync";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";
import { sortedByName } from "@/lib/names";
import { MapLogo } from "./map-logo";

export function NavMaps() {
  const access = useAccess();
  const matchRoute = useMatchRoute();
  const [maps] = useQuery(queries.maps.list());

  if (!can(access, "map.read")) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarMenu>
        <Collapsible defaultOpen render={<SidebarMenuItem />}>
          <SidebarMenuButton
            isActive={globalThis.Boolean(matchRoute({ to: "/maps" }))}
            render={<Link to="/maps" />}
          >
            <MapIcon />
            <span>Maps</span>
          </SidebarMenuButton>
          {Array.isReadonlyArrayNonEmpty(maps) && (
            <>
              <CollapsibleTrigger
                render={<SidebarMenuAction className="data-panel-open:rotate-90" />}
              >
                <ChevronRightIcon />
                <span className="sr-only">Toggle Maps</span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <SidebarMenuSub>
                  {Array.map(sortedByName(maps), (map) => (
                    <SidebarMenuSubItem key={map.id}>
                      <SidebarMenuSubButton
                        isActive={globalThis.Boolean(
                          matchRoute({ to: "/maps/$mapId", params: { mapId: map.id } }),
                        )}
                        render={<Link to="/maps/$mapId" params={{ mapId: map.id }} />}
                      >
                        <MapLogo mediaId={map.logoMediaId} className="size-4 rounded-sm" />
                        <span>{map.name}</span>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  ))}
                </SidebarMenuSub>
              </CollapsibleContent>
            </>
          )}
        </Collapsible>
      </SidebarMenu>
    </SidebarGroup>
  );
}
