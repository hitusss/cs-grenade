import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";

import { queries } from "@cs-grenade/sync";

import { cn } from "@/lib/utils";
import { MemberAvatar } from "./member-avatar";

export function AddedBy({ memberId, className }: { memberId: string; className?: string }) {
  const [member] = useQuery(queries.members.byId({ id: memberId }));
  if (member === undefined) {
    return null;
  }

  return (
    <p className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
      Added by
      <Link
        to="/members/$memberId"
        params={{ memberId: member.id }}
        className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground hover:underline"
      >
        <MemberAvatar member={member} className="size-5" />
        <span className="truncate">{member.name}</span>
      </Link>
    </p>
  );
}
