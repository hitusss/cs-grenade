import { Link, useMatchRoute } from "@tanstack/react-router";
import { MailPlusIcon, ShieldIcon, UsersIcon } from "lucide-react";

import { can } from "@cs-grenade/sync";

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";

/** The settings pages the Member can open. Hidden when there are none. */
export function NavSettings() {
  const access = useAccess();
  const matchRoute = useMatchRoute();
  const settings = [
    {
      to: "/settings/members",
      label: "Members",
      icon: UsersIcon,
      visible: can(access, "member.read"),
    },
    { to: "/settings/roles", label: "Roles", icon: ShieldIcon, visible: can(access, "role.read") },
    {
      to: "/settings/invites",
      label: "Invites",
      icon: MailPlusIcon,
      visible: can(access, "invite.read") || can(access, "invite.create"),
    },
  ] as const;
  const visible = settings.filter((item) => item.visible);

  if (visible.length === 0) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Settings</SidebarGroupLabel>
      <SidebarMenu>
        {visible.map((item) => (
          <SidebarMenuItem key={item.to}>
            <SidebarMenuButton
              isActive={Boolean(matchRoute({ to: item.to, fuzzy: true }))}
              render={<Link to={item.to} />}
            >
              <item.icon />
              <span>{item.label}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
