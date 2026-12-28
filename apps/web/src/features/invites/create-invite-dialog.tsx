import { useQuery } from "@rocicorp/zero/react";
import { useForm } from "@tanstack/react-form";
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
import {
  Field,
  FieldContent,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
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

interface InviteFields {
  readonly lifetime: InviteLifetime;
  readonly roleIds: ReadonlyArray<string>;
}

const emptyInviteFields: InviteFields = { lifetime: "7d", roleIds: [] };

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

const nextRoleIds = (
  roleIds: ReadonlyArray<string>,
  { roleId, checked }: { readonly roleId: string; readonly checked: boolean },
) => (checked ? [...roleIds, roleId] : Array.filter(roleIds, (id) => id !== roleId));

export function CreateInviteDialog({ mutate }: { mutate: SubmitMutation }) {
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const access = useAccess();
  const [roles] = useQuery(queries.roles.list());
  const [open, setOpen] = useState(false);
  const [creation, setCreation] = useState<Creation>(draft);
  const created = Creation.guards.Created(creation);
  const pending = Creation.guards.Pending(creation);
  const createLabel = pending ? "Creating…" : "Create Invite";
  const id = useId();
  const expiryId = `${id}-expiry`;
  const linkId = `${id}-link`;
  const form = useForm({
    defaultValues: emptyInviteFields,
    onSubmit: ({ value }) => create(value),
  });

  const grantable = Array.filter(roles, (role) =>
    canGiveRoleByInvite(access, { ...role, permissions: permissionsOf(role) }),
  );

  const openFresh = (next: boolean) => {
    if (next) {
      form.reset();
      setCreation(draft);
    } else {
      attempt.current?.abort();
    }

    setOpen(next);
  };

  const create = (fields: InviteFields) => {
    attempt.current?.abort();
    const controller = new AbortController();
    attempt.current = controller;
    setCreation(Creation.cases.Pending.make({}));

    Effect.runFork(
      createInvite(mutate, fields).pipe(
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
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!pending) {
                void form.handleSubmit();
              }
            }}
          >
            <FieldGroup>
              <form.Field name="lifetime">
                {(field) => (
                  <Field data-disabled={pending}>
                    <FieldLabel htmlFor={expiryId}>Expire after</FieldLabel>
                    <Select
                      disabled={pending}
                      items={lifetimeItems}
                      value={field.state.value}
                      onValueChange={(value) => {
                        if (value !== null) {
                          field.handleChange(value);
                        }
                      }}
                    >
                      <SelectTrigger id={expiryId} className="w-full" onBlur={field.handleBlur}>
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
                  </Field>
                )}
              </form.Field>
              {Array.isReadonlyArrayNonEmpty(grantable) && (
                <form.Field name="roleIds">
                  {(field) => (
                    <FieldSet>
                      <FieldLegend variant="label">Roles given on joining</FieldLegend>
                      <FieldGroup data-slot="checkbox-group">
                        {Array.map(grantable, (role) => {
                          const roleFieldId = `${id}-role-${role.id}`;
                          return (
                            <Field key={role.id} orientation="horizontal" data-disabled={pending}>
                              <Checkbox
                                id={roleFieldId}
                                disabled={pending}
                                checked={Array.contains(field.state.value, role.id)}
                                onBlur={field.handleBlur}
                                onCheckedChange={(checked) =>
                                  field.handleChange((current) =>
                                    nextRoleIds(current, { roleId: role.id, checked }),
                                  )
                                }
                              />
                              <FieldContent>
                                <FieldLabel htmlFor={roleFieldId} className="items-center">
                                  <RoleDot color={role.color} />
                                  {role.name}
                                </FieldLabel>
                              </FieldContent>
                            </Field>
                          );
                        })}
                      </FieldGroup>
                    </FieldSet>
                  )}
                </form.Field>
              )}
            </FieldGroup>
            {Creation.guards.Failed(creation) && (
              <SubmitFailure status={submitFailed(creationErrorMessage(creation.error))} />
            )}
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {createLabel}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <Field>
              <FieldLabel htmlFor={linkId}>Invite link</FieldLabel>
              <div className="flex gap-2">
                <Input
                  id={linkId}
                  readOnly
                  value={inviteLink(creation.secret)}
                  onFocus={(e) => e.target.select()}
                />
                <CopyButton text={inviteLink(creation.secret)} label="Copy Invite link" />
              </div>
            </Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
