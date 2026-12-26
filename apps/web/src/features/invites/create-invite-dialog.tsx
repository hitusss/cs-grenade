import { useQuery } from "@rocicorp/zero/react";
import { Array, Effect, Match, Schema } from "effect";
import { PlusIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { inviteLifetimes, type InviteLifetime, InviteSecret } from "@cs-grenade/contracts/invites";
import { canGiveRoleByInvite, permissionsOf, queries } from "@cs-grenade/sync";

import { CopyButton } from "@/components/copy-button";
import { SubmitFailure } from "@/components/submit-failure";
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
import { mutationDefect, MutationError, type SubmitMutation } from "@/features/sync/mutation";
import { mutationErrorMessage } from "@/features/sync/mutation-message";
import { submitFailed } from "@/lib/submit-status";
import { createInvite } from "./invite-actions";
import { inviteLink } from "./invite-link";

const lifetimeLabels: globalThis.Record<InviteLifetime, string> = {
  "30m": "30 minutes",
  "1h": "1 hour",
  "6h": "6 hours",
  "12h": "12 hours",
  "1d": "1 day",
  "7d": "7 days",
  never: "Never",
};

const lifetimeItems = Array.map(inviteLifetimes, (value) => ({
  value,
  label: lifetimeLabels[value],
}));

const Creation = Schema.TaggedUnion({
  Draft: {},
  Pending: {},
  Failed: { error: MutationError },
  Created: { secret: InviteSecret },
});
type Creation = typeof Creation.Type;
const draft = Creation.cases.Draft.make({});

const creationFailed = (error: MutationError) =>
  Effect.succeed(Creation.cases.Failed.make({ error }));

const creationErrorMessage = (failure: MutationError) =>
  Match.valueTags(failure, {
    MutationClientError: mutationErrorMessage,
    MutationServerError: mutationErrorMessage,
    MutationSubmissionError: () =>
      "An unexpected error interrupted sending the Invite. Check Invites for the new Invite, revoke it if it is there, then create another.",
    MutationDefect: () =>
      "An unexpected error interrupted Invite creation. Check Invites for the new Invite, revoke it if it is there, then create another.",
    MutationSyncError: ({ phase }) =>
      phase === "client"
        ? "An unexpected error interrupted Invite creation on this device. Check Invites for the new Invite, revoke it if it is there, then create another."
        : "An unexpected error interrupted Invite creation on the server. Check Invites for the new Invite, revoke it if it is there, then create another.",
    MutationTransportError: ({ phase }) =>
      phase === "client"
        ? "This device could not confirm Invite creation. Check Invites for the new Invite, revoke it if it is there, then create another."
        : "The server could not confirm Invite creation. Check Invites for the new Invite, revoke it if it is there, then create another.",
  });

export function CreateInviteDialog({ mutate }: { mutate: SubmitMutation }) {
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const access = useAccess();
  const [roles] = useQuery(queries.roles.list());
  const [open, setOpen] = useState(false);
  const [lifetime, setLifetime] = useState<InviteLifetime>("7d");
  const [roleIds, setRoleIds] = useState<ReadonlyArray<string>>([]);
  const [creation, setCreation] = useState<Creation>(draft);
  const created = Creation.guards.Created(creation);
  const pending = Creation.guards.Pending(creation);
  const createLabel = pending ? "Creating…" : "Create Invite";
  const expiryId = useId();
  const linkId = useId();

  const grantable = Array.filter(roles, (role) =>
    canGiveRoleByInvite(access, { ...role, permissions: permissionsOf(role) }),
  );

  const toggleRole = (roleId: string, checked: boolean) =>
    setRoleIds((current) =>
      checked ? [...current, roleId] : Array.filter(current, (id) => id !== roleId),
    );

  const resetDraft = () => {
    setLifetime("7d");
    setRoleIds([]);
    setCreation(draft);
  };

  const openFresh = (next: boolean) => {
    if (next) {
      resetDraft();
    } else {
      attempt.current?.abort();
    }

    setOpen(next);
  };

  const create = () => {
    attempt.current?.abort();
    const controller = new AbortController();
    attempt.current = controller;
    setCreation(Creation.cases.Pending.make({}));

    Effect.runFork(
      createInvite(mutate, { lifetime, roleIds }).pipe(
        Effect.catchDefect(mutationDefect),
        Effect.map((secret) => Creation.cases.Created.make({ secret })),
        Effect.catchTags({
          MutationSubmissionError: creationFailed,
          MutationDefect: creationFailed,
          MutationClientError: creationFailed,
          MutationServerError: creationFailed,
          MutationSyncError: creationFailed,
          MutationTransportError: creationFailed,
        }),
        Effect.satisfiesErrorType<never>(),
        Effect.map(setCreation),
      ),
      { signal: controller.signal },
    );
  };

  return (
    <Dialog open={open} onOpenChange={openFresh}>
      <DialogTrigger render={<Button />}>
        <PlusIcon /> Create Invite
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{!created ? "Create Invite" : "Invite created"}</DialogTitle>
          <DialogDescription>
            {!created
              ? "Anyone with the link can join once. It stops working after it’s used."
              : "Send this link to the person you want to invite. It works once, and you can’t see it again after closing this."}
          </DialogDescription>
        </DialogHeader>
        {!created ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={expiryId}>Expire after</Label>
              <Select
                disabled={pending}
                items={lifetimeItems}
                value={lifetime}
                onValueChange={(value) => {
                  if (value !== null) {
                    setLifetime(value);
                  }
                }}
              >
                <SelectTrigger id={expiryId} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.map(lifetimeItems, (item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {Array.isReadonlyArrayNonEmpty(grantable) && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-xs font-medium">Roles given on joining</legend>
                {Array.map(grantable, (role) => (
                  <label key={role.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      disabled={pending}
                      checked={Array.contains(roleIds, role.id)}
                      onCheckedChange={(checked) => toggleRole(role.id, checked)}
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
                value={inviteLink(creation.secret)}
                onFocus={(e) => e.target.select()}
              />
              <CopyButton text={inviteLink(creation.secret)} label="Copy Invite link" />
            </div>
          </div>
        )}
        {Creation.guards.Failed(creation) && (
          <SubmitFailure status={submitFailed(creationErrorMessage(creation.error))} />
        )}
        <DialogFooter>
          {!created ? (
            <Button disabled={pending} onClick={create}>
              {createLabel}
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
