import { MailPlusIcon, ShieldIcon, UsersIcon } from "lucide-react";

import { can, type Access } from "@cs-grenade/sync";

export const settingsNavigation = {
  members: {
    to: "/settings/members",
    breadcrumb: { group: "Settings", title: "Members" },
    icon: UsersIcon,
    canAccess: (access: Access) => can(access, "member.read"),
  },
  roles: {
    to: "/settings/roles",
    breadcrumb: { group: "Settings", title: "Roles" },
    icon: ShieldIcon,
    canAccess: (access: Access) => can(access, "role.read"),
  },
  invites: {
    to: "/settings/invites",
    breadcrumb: { group: "Settings", title: "Invites" },
    icon: MailPlusIcon,
    canAccess: (access: Access) => can(access, "invite.read") || can(access, "invite.create"),
  },
} as const;
