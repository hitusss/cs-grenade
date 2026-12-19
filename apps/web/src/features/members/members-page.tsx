import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import { CrownIcon, EllipsisIcon, PlusIcon, UsersIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { can, queries, type Role } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAccess, useOwnerID } from "@/features/access/access-provider";
import { RoleBadge, RoleDot } from "@/features/roles/role-badge";
import { SettingsPage } from "@/features/shell/settings-page";
import { useMutate } from "@/features/sync/use-mutate";
import { formatDate } from "@/lib/format-time";
import { confirmMemberChange, memberActions, type Confirmation } from "./member-actions";
import { MemberAvatar } from "./member-avatar";

export function MembersPage() {
  const access = useAccess();
  const ownerID = useOwnerID();
  const [members, details] = useQuery(queries.members.list());
  const [roles] = useQuery(queries.roles.list());
  const { optimistic, error } = useMutate();
  const [confirmation, setConfirmation] = useState<Confirmation>();

  const confirm = () => {
    if (confirmation === undefined) return;
    optimistic(confirmMemberChange(confirmation));
    setConfirmation(undefined);
  };

  return (
    <SettingsPage
      title="Members"
      description="Everyone who has joined. Give them Roles to decide what they can do."
      allowed={can(access, "member.read")}
      error={error}
    >
      {!members.length ? (
        details.type === "complete" ? (
          <ContentState
            icon={UsersIcon}
            title="No Members yet"
            hint="Members show up here when they join."
          />
        ) : (
          <LoadingState label="Loading Members…" />
        )
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {members.map((member) => {
            const {
              memberRoles,
              isOwner,
              assignable,
              removable,
              transferable,
              canTake,
              give,
              take,
            } = memberActions(access, ownerID, member, roles);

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
                    {member.id === access.userID && <Badge variant="outline">You</Badge>}
                    {member.createdAt !== null && (
                      <span className="text-xs text-muted-foreground">
                        Joined {formatDate(member.createdAt)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {memberRoles.map((role) => (
                      <RoleBadge key={role.id} role={role}>
                        {canTake(role) && (
                          <button
                            type="button"
                            aria-label={`Take ${role.name} from ${member.name}`}
                            className="-mr-1 rounded-sm text-muted-foreground hover:text-foreground"
                            onClick={() => optimistic(take(role.id))}
                          >
                            <XIcon className="size-3" />
                          </button>
                        )}
                      </RoleBadge>
                    ))}
                    {assignable.length > 0 && (
                      <AddRole
                        memberName={member.name}
                        roles={assignable}
                        onAdd={(roleId) => optimistic(give(roleId))}
                      />
                    )}
                  </div>
                </div>
                {(removable || transferable) && (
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
                      {transferable && (
                        <DropdownMenuItem
                          onClick={() =>
                            setConfirmation({
                              kind: "transfer",
                              userId: member.id,
                              name: member.name,
                            })
                          }
                        >
                          <CrownIcon /> Transfer ownership
                        </DropdownMenuItem>
                      )}
                      {removable && (
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() =>
                            setConfirmation({
                              kind: "remove",
                              userId: member.id,
                              name: member.name,
                            })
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
      )}

      <AlertDialog
        open={confirmation !== undefined}
        onOpenChange={(open) => {
          if (!open) setConfirmation(undefined);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmation?.kind === "transfer"
                ? `Make ${confirmation.name} the Owner?`
                : `Remove ${confirmation?.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmation?.kind === "transfer"
                ? "They will be able to manage everything, including you. You keep only the Permissions your Roles give you."
                : "Their account is deleted and they are signed out. They can only come back with a new Invite."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirm}>
              {confirmation?.kind === "transfer" ? "Transfer ownership" : "Remove Member"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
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
        {roles.map((role) => (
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
