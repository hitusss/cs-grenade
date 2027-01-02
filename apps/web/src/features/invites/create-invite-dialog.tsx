import type { InviteLifetime } from "@cs-grenade/contracts/invites";
import type { Access } from "@cs-grenade/sync";
import type { InviteFields } from "./invite-form";
import type { MutationError } from "@/features/sync/mutation";

import { useQuery } from "@rocicorp/zero/react";
import { useForm, useSelector } from "@tanstack/react-form";
import { Array, Effect } from "effect";
import { PlusIcon } from "lucide-react";
import { useId, useState } from "react";

import { inviteLifetimes } from "@cs-grenade/contracts/invites";
import { can, canGiveRoleByInvite, queries, roleGrantOf } from "@cs-grenade/sync";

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
  FieldError,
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
import { MutationFailure } from "@/features/sync/mutation";
import { mutationErrorMessage } from "@/features/sync/mutation-message";
import { QueryFailure } from "@/features/sync/query-failure";
import { useMutate } from "@/features/sync/use-mutate";
import { useLifetime } from "@/hooks/use-lifetime";
import { submitFailed } from "@/lib/submit-status";
import { createInvite } from "./invite-actions";
import { creationOutcomeOf, draft, InviteCreation } from "./invite-creation";
import { emptyInviteFields, nextRoleIdsOf, unavailableRolesOf } from "./invite-form";
import { inviteLinkOf } from "./invite-link";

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

const formatUncertainInvite = (access: Access): string =>
  can(access, "invite.delete")
    ? "Check Invites for the new Invite, revoke it if it is there, then create another."
    : "Check Invites for the new Invite. If it is there, ask a Member who can revoke Invites to revoke it, then create another.";

const creationErrorMessage = (error: MutationError, access: Access) => {
  const nextStep = formatUncertainInvite(access);

  return MutationFailure.match(error.reason, {
    Refused: () => mutationErrorMessage(error),
    MutatorFailed: () => mutationErrorMessage(error),
    SubmissionFailed: () => `An unexpected error interrupted sending the Invite. ${nextStep}`,
    WorkflowCrashed: () => `An unexpected error interrupted Invite creation. ${nextStep}`,
    SyncFailed: ({ phase }) =>
      phase === "client"
        ? `An unexpected error interrupted Invite creation on this device. ${nextStep}`
        : `An unexpected error interrupted Invite creation on the server. ${nextStep}`,
    ConfirmationFailed: ({ phase }) =>
      phase === "client"
        ? `This device could not confirm Invite creation. ${nextStep}`
        : `The server could not confirm Invite creation. ${nextStep}`,
  });
};

export function CreateInviteDialog() {
  const access = useAccess();
  const { mutateConfirmed } = useMutate();
  const [roles, roleDetails] = useQuery(queries.roles.list());
  const [open, setOpen] = useState(false);
  const { run } = useLifetime(open);
  const [creation, setCreation] = useState<InviteCreation>(draft);
  const created = InviteCreation.guards.Created(creation);
  const pending = InviteCreation.guards.Pending(creation);
  const createLabel = pending ? "Creating…" : "Create Invite";
  const id = useId();
  const expiryId = `${id}-expiry`;
  const linkId = `${id}-link`;
  const form = useForm({
    defaultValues: emptyInviteFields,
    onSubmit: ({ value }) => create(value),
  });

  const roleIds = useSelector(form.store, ({ values }) => values.roleIds);
  const grantable = Array.filter(roles, (role) => canGiveRoleByInvite(access, roleGrantOf(role)));
  const unavailable = pending ? [] : unavailableRolesOf(roleIds, { roles, grantable });
  const hasUnavailable = Array.isReadonlyArrayNonEmpty(unavailable);
  const canCreate = !pending && !hasUnavailable;
  const choices = [
    ...Array.map(grantable, ({ id, name, color }) => ({ id, name, color })),
    ...Array.map(unavailable, ({ id, name }) => ({
      id,
      name: `${name} (unavailable)`,
      color: null,
    })),
  ];

  const openFresh = (next: boolean) => {
    if (pending) {
      return;
    }

    if (next) {
      form.reset();
      setCreation(draft);
    }

    setOpen(next);
  };

  const create = (fields: InviteFields) => {
    setCreation(InviteCreation.cases.Pending.make({}));

    const creation = mutateConfirmed(createInvite(fields));
    run(Effect.map(creationOutcomeOf(creation), setCreation));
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
              ? "Anyone with the link can join once. It stops working after it's used."
              : "Send this link to the person you want to invite. It works once, and you can't see it again after closing this."}
          </DialogDescription>
        </DialogHeader>
        {!created ? (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (canCreate) {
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
              {can(access, "member.update") && (
                <QueryFailure details={roleDetails} subject="Roles" />
              )}
              {Array.isReadonlyArrayNonEmpty(choices) && (
                <form.Field name="roleIds">
                  {(field) => (
                    <FieldSet>
                      <FieldLegend variant="label">Roles given on joining</FieldLegend>
                      <FieldGroup data-slot="checkbox-group">
                        {Array.map(choices, (role) => {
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
                                    nextRoleIdsOf(current, { roleId: role.id, checked }),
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
                      {hasUnavailable && (
                        <FieldError>
                          You can't give a Role you chose any more. Clear the unavailable Roles to
                          create the Invite.
                        </FieldError>
                      )}
                    </FieldSet>
                  )}
                </form.Field>
              )}
            </FieldGroup>
            {InviteCreation.guards.Failed(creation) && (
              <SubmitFailure status={submitFailed(creationErrorMessage(creation.error, access))} />
            )}
            <DialogFooter>
              <Button type="submit" disabled={!canCreate}>
                {createLabel}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <Field>
              <FieldLabel htmlFor={linkId}>Invite link</FieldLabel>
              <div className="flex flex-wrap gap-2">
                <Input
                  id={linkId}
                  className="min-w-0 flex-1"
                  readOnly
                  value={inviteLinkOf(creation.secret)}
                  onFocus={(e) => e.target.select()}
                />
                <CopyButton text={inviteLinkOf(creation.secret)} label="Copy Invite link" />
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
