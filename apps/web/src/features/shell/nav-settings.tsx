import { Link, useMatchRoute } from "@tanstack/react-router";
import { Array, Record, pipe } from "effect";

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";
import { settingsNavigation } from "./settings-navigation";

export function NavSettings() {
  const access = useAccess();
  const matchRoute = useMatchRoute();
  const visible = pipe(
    settingsNavigation,
    Record.values,
    Array.filter((item) => item.canAccess(access)),
  );

  if (!Array.isReadonlyArrayNonEmpty(visible)) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{visible[0].breadcrumb.group}</SidebarGroupLabel>
      <SidebarMenu>
        {Array.map(visible, (item) => (
          <SidebarMenuItem key={item.to}>
            <SidebarMenuButton
              isActive={globalThis.Boolean(matchRoute({ to: item.to, fuzzy: true }))}
              render={<Link to={item.to} />}
            >
              <item.icon />
              <span>{item.breadcrumb.title}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
