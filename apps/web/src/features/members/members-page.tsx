import { useQuery } from "@rocicorp/zero/react";
import { CrownIcon, EllipsisIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import {
  can,
  canGiveRole,
  canRemoveMember,
  canTakeRole,
  mutators,
  permissionsOf,
  queries,
  rankOf,
  type MemberRank,
  type Role,
} from "@cs-grenade/sync";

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
import { MemberAvatar } from "./member-avatar";

type Confirmation =
  | { readonly kind: "remove"; readonly userId: string; readonly name: string }
  | { readonly kind: "transfer"; readonly userId: string; readonly name: string };

export function MembersPage() {
  const access = useAccess();
  const ownerID = useOwnerID();
  const [members] = useQuery(queries.members.list());
  const [roles] = useQuery(queries.roles.list());
  const { mutate, error } = useMutate();
  const [confirmation, setConfirmation] = useState<Confirmation>();

  const confirm = () => {
    if (confirmation === undefined) return;
    mutate(
      confirmation.kind === "remove"
        ? mutators.members.remove({ userId: confirmation.userId })
        : mutators.ownership.transfer({ userId: confirmation.userId }),
    );
    setConfirmation(undefined);
  };

  return (
    <SettingsPage
      title="Members"
      description="Everyone who has joined. Give them Roles to decide what they can do."
      allowed={can(access, "member.read")}
      error={error}
    >
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {members.map((member) => {
          const memberRoles = member.memberRoles
            .flatMap((memberRole) => memberRole.role ?? [])
            .sort((a, b) => b.rank - a.rank);
          const isOwner = member.id === ownerID;
          const rank: MemberRank = {
            userID: member.id,
            isOwner,
            rank: isOwner ? Number.POSITIVE_INFINITY : rankOf(memberRoles),
          };
          const held = new Set(memberRoles.map((role) => role.id));
          const assignable = roles.filter(
            (role) =>
              !held.has(role.id) &&
              canGiveRole(access, rank, { ...role, permissions: permissionsOf(role) }),
          );
          const removable = canRemoveMember(access, rank);
          const transferable = access.isOwner && member.id !== access.userID;

          return (
            <li key={member.id} className="flex items-start gap-3 p-3" aria-label={member.name}>
              <MemberAvatar member={member} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{member.name}</span>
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
                      {canTakeRole(access, rank, role) && (
                        <button
                          type="button"
                          aria-label={`Take ${role.name} from ${member.name}`}
                          className="-mr-1 rounded-sm text-muted-foreground hover:text-foreground"
                          onClick={() =>
                            mutate(
                              mutators.members.removeRole({ userId: member.id, roleId: role.id }),
                            )
                          }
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
                      onAdd={(roleId) =>
                        mutate(mutators.members.addRole({ userId: member.id, roleId }))
                      }
                    />
                  )}
                </div>
              </div>
              {(removable || transferable) && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button variant="ghost" size="icon" aria-label={`More for ${member.name}`} />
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
                          setConfirmation({ kind: "remove", userId: member.id, name: member.name })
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
