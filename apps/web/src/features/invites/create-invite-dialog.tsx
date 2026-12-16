import type { InviteId } from "@cs-grenade/contracts/invites";
import type { useMutate } from "@/features/sync/use-mutate";

import { useQuery } from "@rocicorp/zero/react";
import { Data, Effect } from "effect";
import { PlusIcon } from "lucide-react";
import { useId, useState } from "react";

import { inviteLifetimes, type InviteLifetime } from "@cs-grenade/contracts";
import { canGiveRoleByInvite, mutators, permissionsOf, queries } from "@cs-grenade/sync";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAccess } from "@/features/access/access-provider";
import { RoleDot } from "@/features/roles/role-badge";
import { CopyButton } from "./copy-button";
import { inviteLink, newInviteId } from "./invite-link";

const lifetimeLabels: Record<InviteLifetime, string> = {
  "30m": "30 minutes",
  "1h": "1 hour",
  "6h": "6 hours",
  "12h": "12 hours",
  "1d": "1 day",
  "7d": "7 days",
  never: "Never",
};

const lifetimeItems = inviteLifetimes.map((value) => ({ value, label: lifetimeLabels[value] }));

type Submit = ReturnType<typeof useMutate>["mutateConfirmed"];
type Creation = Data.TaggedEnum<{
  Draft: {};
  Pending: {};
  Failed: { readonly message: string };
  Created: { readonly id: InviteId };
}>;
const Creation = Data.taggedEnum<Creation>();

const createInvite = Effect.fn("Invites.create")(function* (
  submit: Submit,
  lifetime: InviteLifetime,
  roleIds: ReadonlyArray<string>,
) {
  const id = newInviteId();
  yield* submit(mutators.invites.create({ id, lifetime, roleIds: [...roleIds] }));
  return id;
});

export function CreateInviteDialog({ mutate }: { mutate: Submit }) {
  const access = useAccess();
  const [roles] = useQuery(queries.roles.list());
  const [open, setOpen] = useState(false);
  const [lifetime, setLifetime] = useState<InviteLifetime>("7d");
  const [roleIds, setRoleIds] = useState<ReadonlyArray<string>>([]);
  const [creation, setCreation] = useState<Creation>(() => Creation.Draft());
  const created = creation._tag === "Created" ? creation.id : undefined;
  const pending = creation._tag === "Pending";
  const expiryId = useId();
  const linkId = useId();

  const grantable = roles.filter((role) =>
    canGiveRoleByInvite(access, { ...role, permissions: permissionsOf(role) }),
  );

  const resetDraft = () => {
    setLifetime("7d");
    setRoleIds([]);
    setCreation(Creation.Draft());
  };

  const openFresh = (next: boolean) => {
    if (next) resetDraft();
    setOpen(next);
  };

  const create = async () => {
    const attempt = Creation.Pending();
    setCreation(attempt);
    const result = await Effect.runPromise(
      createInvite(mutate, lifetime, roleIds).pipe(
        Effect.match({
          onSuccess: (id) => Creation.Created({ id }),
          onFailure: ({ message }) => Creation.Failed({ message }),
        }),
      ),
    );
    setCreation((current) => (current === attempt ? result : current));
  };

  return (
    <Dialog open={open} onOpenChange={openFresh}>
      <DialogTrigger render={<Button />}>
        <PlusIcon /> Create Invite
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{created === undefined ? "Create Invite" : "Invite created"}</DialogTitle>
          <DialogDescription>
            {created === undefined
              ? "Anyone with the link can join once. It stops working after it’s used."
              : "Send this link to the person you want to invite. It works once."}
          </DialogDescription>
        </DialogHeader>
        {created === undefined ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={expiryId}>Expire after</Label>
              <Select
                disabled={pending}
                items={lifetimeItems}
                value={lifetime}
                onValueChange={(value) => {
                  if (value !== null) setLifetime(value);
                }}
              >
                <SelectTrigger id={expiryId} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {lifetimeItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {grantable.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-xs font-medium">Roles given on joining</legend>
                {grantable.map((role) => (
                  <label key={role.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      disabled={pending}
                      checked={roleIds.includes(role.id)}
                      onCheckedChange={(checked) =>
                        setRoleIds((current) =>
                          checked
                            ? [...current, role.id]
                            : current.filter((roleId) => roleId !== role.id),
                        )
                      }
                    />
                    <RoleDot color={role.color} />
                    {role.name}
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Label htmlFor={linkId}>Invite link</Label>
            <div className="flex gap-2">
              <Input
                id={linkId}
                readOnly
                value={inviteLink(created)}
                onFocus={(e) => e.target.select()}
              />
              <CopyButton text={inviteLink(created)} label="Copy Invite link" />
            </div>
          </div>
        )}
        {creation._tag === "Failed" && (
          <p role="alert" className="text-sm text-destructive">
            {creation.message}
          </p>
        )}
        <DialogFooter>
          {created === undefined ? (
            <Button disabled={pending} onClick={create}>
              {pending ? "Creating…" : "Create Invite"}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setOpen(false)}>
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
