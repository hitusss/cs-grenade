import { MailPlusIcon, ShieldIcon, UsersIcon } from "lucide-react";

export const settingsNavigation = {
  members: {
    to: "/settings/members",
    breadcrumb: { group: "Settings", title: "Members" },
    icon: UsersIcon,
    permission: "member.read",
  },
  roles: {
    to: "/settings/roles",
    breadcrumb: { group: "Settings", title: "Roles" },
    icon: ShieldIcon,
    permission: "role.read",
  },
  invites: {
    to: "/settings/invites",
    breadcrumb: { group: "Settings", title: "Invites" },
    icon: MailPlusIcon,
    permission: "invite.read",
  },
} as const;
