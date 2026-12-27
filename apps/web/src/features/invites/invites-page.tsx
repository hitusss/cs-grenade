import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";
import { MailIcon, TrashIcon } from "lucide-react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState } from "@/components/content-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { assignedRoles } from "@/features/roles/assigned-roles";
import { RoleBadge } from "@/features/roles/role-badge";
import { SettingsPage } from "@/features/shell/settings-page";
import { EmptyResult } from "@/features/sync/empty-result";
import { useMutate } from "@/features/sync/use-mutate";
import { useNow } from "@/hooks/use-now";
import { formatRelativeOrDate } from "@/lib/format-time";
import { CreateInviteDialog } from "./create-invite-dialog";
import { revokeInvite } from "./invite-actions";
import { blockedMessageOf, InviteStatus, inviteStatusOf } from "./invite-status";
import { useInviteCreators } from "./use-invite-creators";

interface InviteCreation {
  readonly createdAt: number | null;
  readonly createdBy: { readonly name: string } | undefined;
}

const creatorNameOf = ({ createdBy }: Pick<InviteCreation, "createdBy">) =>
  createdBy?.name ?? "a Member";

const creationLabelOf = (invite: InviteCreation, now: Option.Option<number>): string => {
  const { createdAt } = invite;
  const creator = creatorNameOf(invite);

  return createdAt === null
    ? `Created by ${creator}`
    : `Created ${formatRelativeOrDate(createdAt, now)} by ${creator}`;
};

export function InvitesPage() {
  const access = useAccess();
  const [invites, details] = useQuery(queries.invites.list());
  const { optimistic, mutateConfirmed, status } = useMutate();
  const now = useNow();
  const creators = useInviteCreators();
  const canCreate = can(access, "invite.create");
  const emptyHint = canCreate
    ? "Create an Invite to let someone join."
    : "Unused Invites show up here.";

  return (
    <SettingsPage
      title="Invites"
      description="Only people with an Invite can join. Each Invite link works once and is shown only when it’s created."
      allowed={canCreate || can(access, "invite.read")}
      status={status}
      actions={canCreate && <CreateInviteDialog mutate={mutateConfirmed} />}
    >
      {Array.match(invites, {
        onEmpty: () => (
          <EmptyResult details={details} loadingLabel="Loading Invites…" subject="Invites">
            <ContentState icon={MailIcon} title="No Invites waiting to be used." hint={emptyHint} />
          </EmptyResult>
        ),
        onNonEmpty: (invites) => (
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {Array.map(invites, (invite) => {
              const { expiresAt } = invite;
              const inviteStatus = inviteStatusOf(invite, { now, creators });
              const expired = InviteStatus.$is("Expired")(inviteStatus);
              const roles = assignedRoles(invite.inviteRoles);
              const expiration =
                expiresAt === null
                  ? "Never expires"
                  : `Expires ${formatRelativeOrDate(expiresAt, now)}`;
              const creationLabel = creationLabelOf(invite, now);
              const revocable =
                invite.createdById === access.userID || can(access, "invite.delete");

              return (
                <li
                  key={invite.id}
                  aria-label={`Invite: ${creationLabel}`}
                  className="flex flex-wrap items-center gap-3 p-3"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="truncate text-sm">{creationLabel}</span>
                    <div className="text-xs text-muted-foreground">
                      {InviteStatus.$match(inviteStatus, {
                        Open: () => <span>{expiration}</span>,
                        Expired: () => <Badge variant="destructive">Expired</Badge>,
                        Blocked: ({ block }) => (
                          <div className="flex flex-col items-start gap-1.5">
                            <Badge variant="destructive">Not working</Badge>
                            <span>{blockedMessageOf(block, creatorNameOf(invite))}</span>
                            <span>{expiration}</span>
                          </div>
                        ),
                      })}
                    </div>
                    {Array.isReadonlyArrayNonEmpty(roles) && (
                      <div className="flex flex-wrap gap-1.5">
                        {Array.map(roles, (role) => (
                          <RoleBadge key={role.id} role={role} />
                        ))}
                      </div>
                    )}
                  </div>
                  {revocable && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => optimistic(revokeInvite(invite.id))}
                    >
                      <TrashIcon /> {expired ? "Delete" : "Revoke"}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ),
      })}
    </SettingsPage>
  );
}
