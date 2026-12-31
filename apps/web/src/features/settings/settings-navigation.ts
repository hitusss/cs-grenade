import { MailPlusIcon, ShieldIcon, UsersIcon } from "lucide-react";

import { canOpenInvites, canOpenMembers, canOpenRoles } from "@/features/access/page-access";

export const settingsNavigation = {
  members: {
    to: "/settings/members",
    breadcrumb: { group: "Settings", title: "Members" },
    icon: UsersIcon,
    canAccess: canOpenMembers,
  },
  roles: {
    to: "/settings/roles",
    breadcrumb: { group: "Settings", title: "Roles" },
    icon: ShieldIcon,
    canAccess: canOpenRoles,
  },
  invites: {
    to: "/settings/invites",
    breadcrumb: { group: "Settings", title: "Invites" },
    icon: MailPlusIcon,
    canAccess: canOpenInvites,
  },
} as const;
