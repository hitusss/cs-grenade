import { useQuery } from "@rocicorp/zero/react";

import { queries } from "@cs-grenade/sync";

import { MemberAvatar } from "./member-avatar";

export function MemberBreadcrumb({ memberId }: { memberId: string }) {
  const [member] = useQuery(queries.members.byId({ id: memberId }));

  if (member === undefined) {
    return null;
  }

  return (
    <>
      <MemberAvatar member={member} className="size-5" />
      <span className="truncate">{member.name}</span>
    </>
  );
}
