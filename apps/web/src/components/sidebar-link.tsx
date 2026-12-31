import type { LinkProps } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";

import { Link, useMatchRoute } from "@tanstack/react-router";

import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

export function SidebarLink({
  to,
  icon: Icon,
  label,
}: {
  to: NonNullable<LinkProps["to"]>;
  icon: LucideIcon;
  label: string;
}) {
  const matchRoute = useMatchRoute();

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={globalThis.Boolean(matchRoute({ to, fuzzy: true }))}
        render={<Link to={to} />}
      >
        <Icon />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
