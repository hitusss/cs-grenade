import type { User } from "better-auth";
import type { ComponentProps } from "react";

import { Link, useMatchRoute } from "@tanstack/react-router";
import { MailPlusIcon, ShieldIcon, UsersIcon } from "lucide-react";

import { can } from "@cs-grenade/sync";

import logo from "@/assets/logo.svg?url&no-inline";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-provider";
import { NavUser } from "@/features/auth/nav-user";
import { ModeToggle } from "@/features/theme/mode-toggle";

export function AppSidebar({ user, ...props }: ComponentProps<typeof Sidebar> & { user: User }) {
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
  const visibleSettings = settings.filter((item) => item.visible);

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
      <SidebarContent>
        {visibleSettings.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Settings</SidebarGroupLabel>
            <SidebarMenu>
              {visibleSettings.map((item) => (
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
        )}
      </SidebarContent>
      <SidebarFooter className="mt-auto">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <NavUser user={user} />
          <ModeToggle />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
