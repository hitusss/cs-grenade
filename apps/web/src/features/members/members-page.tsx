import type { Role } from "@cs-grenade/sync";

import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import { Array, Option, Schema } from "effect";
import { CrownIcon, EllipsisIcon, PlusIcon, UsersIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { can, queries } from "@cs-grenade/sync";

import { ConfirmationContent } from "@/components/confirmation";
import { ContentState } from "@/components/content-state";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAccess, useOwnerId } from "@/features/access/access-provider";
import { transferOwnership } from "@/features/ownership/ownership-actions";
import { RoleBadge, RoleDot } from "@/features/roles/role-badge";
import { SettingsPage } from "@/features/settings/settings-page";
import { EmptyResult } from "@/features/sync/empty-result";
import { QueryFailure } from "@/features/sync/query-failure";
import { useMutate } from "@/features/sync/use-mutate";
import { formatDate } from "@/lib/format-time";
import { sortedByName } from "@/lib/names";
import { giveRole, removeMember, takeRole } from "./member-actions";
import { MemberAvatar } from "./member-avatar";
import { memberControlsOf } from "./member-controls";

const memberChange = { userId: Schema.String, name: Schema.String };

const Confirmation = Schema.TaggedUnion({ Remove: memberChange, Transfer: memberChange });
type Confirmation = typeof Confirmation.Type;

const confirmationTextOf = (confirmation: Confirmation) =>
  Confirmation.match(confirmation, {
    Transfer: ({ name }) => ({
      title: `Make ${name} the Owner?`,
      description:
        "They will be able to manage everything, including you. You keep only the Permissions your Roles give you.",
      action: "Transfer ownership",
    }),
    Remove: ({ name }) => ({
      title: `Remove ${name}?`,
      description:
        "They are removed from CS-Grenade and signed out. They can only come back with a new Invite.",
      action: "Remove Member",
    }),
  });

const confirmedActionOf = (confirmation: Confirmation) =>
  Confirmation.match(confirmation, {
    Transfer: ({ userId }) => transferOwnership(userId),
    Remove: ({ userId }) => removeMember(userId),
  });

export function MembersPage() {
  const access = useAccess();
  const ownerId = useOwnerId();
  const [members, details] = useQuery(queries.members.list());
  const [roles, roleDetails] = useQuery(queries.roles.list());
  const { optimistic, status } = useMutate();
  const [confirmation, setConfirmation] = useState<Option.Option<Confirmation>>(Option.none);
  const closeConfirmation = () => setConfirmation(Option.none());

  const confirm = () => {
    if (Option.isNone(confirmation)) {
      return;
    }

    optimistic(confirmedActionOf(confirmation.value));
    closeConfirmation();
  };

  return (
    <SettingsPage
      title="Members"
      description="Everyone who has joined. Give them Roles to decide what they can do."
      allowed={can(access, "member.read")}
      status={status}
    >
      {can(access, "role.read") && <QueryFailure details={roleDetails} subject="Roles" />}
      {Array.match(members, {
        onEmpty: () => (
          <EmptyResult details={details} loadingLabel="Loading Members…" subject="Members">
            <ContentState
              icon={UsersIcon}
              title="No Members yet"
              hint="Members show up here when they join."
            />
          </EmptyResult>
        ),
        onNonEmpty: (members) => (
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {Array.map(sortedByName(members), (member) => {
              const {
                memberRoles,
                isOwner,
                assignable,
                canRemoveMember,
                canTransferOwnership,
                canTakeRole,
              } = memberControlsOf(access, { ownerId, member, roles });
              const change = { userId: member.id, name: member.name };

              return (
                <li key={member.id} className="flex items-start gap-3 p-3" aria-label={member.name}>
                  <MemberAvatar member={member} />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to="/members/$memberId"
                        params={{ memberId: member.id }}
                        className="truncate font-medium hover:underline"
                      >
                        {member.name}
                      </Link>
                      {isOwner && (
                        <Badge variant="secondary">
                          <CrownIcon /> Owner
                        </Badge>
                      )}
                      {member.id === access.userId && <Badge variant="outline">You</Badge>}
                      {member.createdAt !== null && (
                        <span className="text-xs text-muted-foreground">
                          Joined {formatDate(member.createdAt)}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {Array.map(memberRoles, (role) => (
                        <RoleBadge key={role.id} role={role}>
                          {canTakeRole(role) && (
                            <button
                              type="button"
                              aria-label={`Take ${role.name} from ${member.name}`}
                              className="-mr-1 rounded-sm text-muted-foreground hover:text-foreground"
                              onClick={() =>
                                optimistic(takeRole({ userId: member.id, roleId: role.id }))
                              }
                            >
                              <XIcon className="size-3" />
                            </button>
                          )}
                        </RoleBadge>
                      ))}
                      {Array.isReadonlyArrayNonEmpty(assignable) && (
                        <AddRole
                          memberName={member.name}
                          roles={assignable}
                          onAdd={(roleId) => optimistic(giveRole({ userId: member.id, roleId }))}
                        />
                      )}
                    </div>
                  </div>
                  {(canRemoveMember || canTransferOwnership) && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`More for ${member.name}`}
                          />
                        }
                      >
                        <EllipsisIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {canTransferOwnership && (
                          <DropdownMenuItem
                            onClick={() =>
                              setConfirmation(Option.some(Confirmation.cases.Transfer.make(change)))
                            }
                          >
                            <CrownIcon /> Transfer ownership
                          </DropdownMenuItem>
                        )}
                        {canRemoveMember && (
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() =>
                              setConfirmation(Option.some(Confirmation.cases.Remove.make(change)))
                            }
                          >
                            <XIcon /> Remove Member
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </li>
              );
            })}
          </ul>
        ),
      })}

      <AlertDialog
        open={Option.isSome(confirmation)}
        onOpenChange={(open) => {
          if (!open) {
            closeConfirmation();
          }
        }}
      >
        {Option.isSome(confirmation) && (
          <ConfirmationContent {...confirmationTextOf(confirmation.value)} onConfirm={confirm} />
        )}
      </AlertDialog>
    </SettingsPage>
  );
}

function AddRole({
  memberName,
  roles,
  onAdd,
}: {
  memberName: string;
  roles: ReadonlyArray<Role>;
  onAdd: (roleId: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="outline" size="icon-sm" aria-label={`Give ${memberName} a Role`} />
        }
      >
        <PlusIcon />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 gap-1 p-1">
        {Array.map(roles, (role) => (
          <button
            key={role.id}
            type="button"
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
            onClick={() => {
              onAdd(role.id);
              setOpen(false);
            }}
          >
            <RoleDot color={role.color} />
            <span className="truncate">{role.name}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
