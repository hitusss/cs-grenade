import { Array, pipe, Record } from "effect";

import { can } from "@cs-grenade/sync";

import { SidebarLink } from "@/components/sidebar-link";
import { SidebarGroup, SidebarGroupLabel, SidebarMenu } from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";
import { settingsNavigation } from "./settings-navigation";

export function NavSettings() {
  const access = useAccess();
  const visible = pipe(
    settingsNavigation,
    Record.values,
    Array.filter((item) => can(access, item.permission)),
  );

  if (!Array.isReadonlyArrayNonEmpty(visible)) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{visible[0].breadcrumb.group}</SidebarGroupLabel>
      <SidebarMenu>
        {Array.map(visible, (item) => (
          <SidebarLink key={item.to} to={item.to} icon={item.icon} label={item.breadcrumb.title} />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
