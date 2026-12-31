import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";
import { CrownIcon, UserIcon } from "lucide-react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState } from "@/components/content-state";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAccess, useOwnerId } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/access/restricted-page";
import { GrenadeLineupsTable } from "@/features/grenade-lineups/grenade-lineups-table";
import { assignedRolesOf } from "@/features/roles/assigned-roles";
import { RoleBadge } from "@/features/roles/role-badge";
import { EmptyResult } from "@/features/sync/empty-result";
import { TacticsTable } from "@/features/tactics/tactics-table";
import { formatDate } from "@/lib/format-time";
import { MemberAvatar } from "./member-avatar";

export function MemberProfilePage({ memberId }: { memberId: string }) {
  const access = useAccess();
  const ownerId = useOwnerId();
  const [member, details] = useQuery(queries.members.byId({ id: memberId }));

  if (memberId !== access.userId && !can(access, "member.read")) {
    return <RestrictedPage title="Member Profile" action="view Members" />;
  }

  if (member === undefined) {
    return (
      <EmptyResult
        details={details}
        loadingLabel="Loading Member Profile…"
        subject="this Member Profile"
      >
        <ContentState
          icon={UserIcon}
          heading="h1"
          title="Member not found"
          hint="They may have been removed. Check the Member link with the Owner."
        />
      </EmptyResult>
    );
  }

  const roles = assignedRolesOf(member.memberRoles);
  const isSelf = member.id === access.userId;
  const emptyTacticsHint = isSelf
    ? "Tactics you add show up here."
    : `Tactics ${member.name} adds show up here.`;
  const grenadeLineups = can(access, "grenadeLineup.read") && (
    <GrenadeLineupsTable
      key={member.id}
      profile={{
        memberId: member.id,
        emptyHint: isSelf
          ? "Grenade Lineups you add to a Map show up here."
          : `Grenade Lineups ${member.name} adds to a Map show up here.`,
      }}
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <div className="flex items-center gap-4">
        <MemberAvatar member={member} className="size-16 text-xl" />
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-bold">{member.name}</h1>
            {Option.contains(ownerId, member.id) && (
              <Badge variant="secondary">
                <CrownIcon /> Owner
              </Badge>
            )}
            {isSelf && <Badge variant="outline">You</Badge>}
          </div>
          {member.createdAt !== null && (
            <p className="text-sm text-muted-foreground">Joined {formatDate(member.createdAt)}</p>
          )}
          {Array.isReadonlyArrayNonEmpty(roles) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {Array.map(roles, (role) => (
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
                emptyHint: emptyTacticsHint,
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
