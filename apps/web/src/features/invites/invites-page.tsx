import { useQuery } from "@rocicorp/zero/react";
import { Clock, Effect, Schedule } from "effect";
import { MailIcon, TrashIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { RoleBadge } from "@/features/roles/role-badge";
import { SettingsPage } from "@/features/shell/settings-page";
import { useMutate } from "@/features/sync/use-mutate";
import { formatRelative } from "@/lib/format-time";
import { CopyButton } from "./copy-button";
import { CreateInviteDialog } from "./create-invite-dialog";
import { revokeInvite } from "./invite-actions";
import { inviteLink } from "./invite-link";

function useNow() {
  const [now, setNow] = useState(() => Effect.runSync(Clock.currentTimeMillis));
  useEffect(() => {
    const updateTime = Clock.currentTimeMillis.pipe(
      Effect.map(setNow),
      Effect.repeat(Schedule.spaced("1 minute")),
    );
    const controller = new AbortController();
    Effect.runFork(updateTime, { signal: controller.signal });
    return () => controller.abort();
  }, []);
  return now;
}

export function InvitesPage() {
  const access = useAccess();
  const [invites, details] = useQuery(queries.invites.list());
  const { optimistic, mutateConfirmed, error } = useMutate();
  const now = useNow();
  const canCreate = can(access, "invite.create");

  return (
    <SettingsPage
      title="Invites"
      description="Only people with an Invite can join. Each Invite link works once."
      allowed={canCreate || can(access, "invite.read")}
      error={error}
      actions={canCreate && <CreateInviteDialog mutate={mutateConfirmed} />}
    >
      {invites.length === 0 ? (
        details.type === "complete" ? (
          <ContentState
            icon={MailIcon}
            title="No Invites waiting to be used."
            hint={
              canCreate ? "Create an Invite to let someone join." : "Unused Invites show up here."
            }
          />
        ) : (
          <LoadingState label="Loading Invites…" />
        )
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {invites.map((invite) => {
            const expired = invite.expiresAt !== null && invite.expiresAt <= now;
            const roles = invite.inviteRoles
              .flatMap((inviteRole) => inviteRole.role ?? [])
              .sort((a, b) => b.rank - a.rank);
            const revocable = invite.createdById === access.userID || can(access, "invite.delete");
            return (
              <li
                key={invite.id}
                aria-label={`Invite ${invite.id.slice(0, 6)}`}
                className="flex flex-wrap items-center gap-3 p-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <code className="truncate text-xs">{inviteLink(invite.id)}</code>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>Created by {invite.createdBy?.name}</span>
                    <span aria-hidden>·</span>
                    {expired ? (
                      <Badge variant="destructive">Expired</Badge>
                    ) : (
                      <span>
                        {invite.expiresAt === null
                          ? "Never expires"
                          : `Expires ${formatRelative(invite.expiresAt, now)}`}
                      </span>
                    )}
                  </div>
                  {roles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {roles.map((role) => (
                        <RoleBadge key={role.id} role={role} />
                      ))}
                    </div>
                  )}
                </div>
                {!expired && <CopyButton text={inviteLink(invite.id)} label="Copy Invite link" />}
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
      )}
    </SettingsPage>
  );
}
