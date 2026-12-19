import { useQuery } from "@rocicorp/zero/react";
import { CrownIcon, UserIcon } from "lucide-react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAccess, useOwnerID } from "@/features/access/access-provider";
import { RoleBadge } from "@/features/roles/role-badge";
import { TacticsTable } from "@/features/tactics/tactics-table";
import { formatDate } from "@/lib/format-time";
import { MemberAvatar } from "./member-avatar";
import { MemberGrenadeLineups } from "./member-grenade-lineups";

export function MemberProfilePage({ memberId }: { memberId: string }) {
  const access = useAccess();
  const ownerID = useOwnerID();
  const [member, details] = useQuery(queries.members.byId({ id: memberId }));

  if (member === undefined) {
    return details.type === "complete" ? (
      <ContentState
        icon={UserIcon}
        heading="h1"
        title="Member not found"
        hint="They may have been removed, or you don’t have permission to view Members."
      />
    ) : (
      <LoadingState label="Loading Member Profile…" />
    );
  }

  const roles = member.memberRoles
    .flatMap(({ role }) => role ?? [])
    .sort((a, b) => b.rank - a.rank);
  const isSelf = member.id === access.userID;
  const grenadeLineups = can(access, "grenadeLineup.read") && (
    <MemberGrenadeLineups
      key={member.id}
      memberId={member.id}
      emptyHint={
        isSelf
          ? "Grenade Lineups you add to a Map show up here."
          : `Grenade Lineups ${member.name} adds to a Map show up here.`
      }
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <div className="flex items-center gap-4">
        <MemberAvatar member={member} className="size-16 text-xl" />
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-bold">{member.name}</h1>
            {member.id === ownerID && (
              <Badge variant="secondary">
                <CrownIcon /> Owner
              </Badge>
            )}
            {isSelf && <Badge variant="outline">You</Badge>}
          </div>
          {member.createdAt !== null && (
            <p className="text-sm text-muted-foreground">Joined {formatDate(member.createdAt)}</p>
          )}
          {roles.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {roles.map((role) => (
                <RoleBadge key={role.id} role={role} />
              ))}
            </div>
          )}
        </div>
      </div>
      {can(access, "tactic.read") ? (
        <Tabs key={member.id} defaultValue="grenadeLineups" className="min-w-0 gap-4">
          <TabsList aria-label="Profile contributions">
            <TabsTrigger value="grenadeLineups">Grenade Lineups</TabsTrigger>
            <TabsTrigger value="tactics">Tactics</TabsTrigger>
          </TabsList>
          <TabsContent value="grenadeLineups" keepMounted>
            {grenadeLineups}
          </TabsContent>
          <TabsContent value="tactics" keepMounted>
            <TacticsTable
              profile={{
                memberId: member.id,
                emptyHint: isSelf
                  ? "Tactics you add show up here."
                  : `Tactics ${member.name} adds show up here.`,
              }}
            />
          </TabsContent>
        </Tabs>
      ) : (
        grenadeLineups
      )}
    </div>
  );
}
