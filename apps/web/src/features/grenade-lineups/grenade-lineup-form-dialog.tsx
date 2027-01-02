import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { LandingSpot } from "@cs-grenade/sync";
import type { QueryResultDetails } from "@rocicorp/zero";
import type { GrenadeLineupFields } from "./grenade-lineup-form";
import type { RadarsUppermostFirst } from "@/features/maps/viewed-radar";
import type { Mutation } from "@/features/sync/mutation";

import { useSelector } from "@tanstack/react-form";
import { Array, Equal, Option } from "effect";
import { useId } from "react";

import { useDiscardChanges } from "@/components/discard-changes";
import { MarkdownEditor } from "@/components/markdown/markdown";
import { SaveDialogFooter } from "@/components/save-dialog-footer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { mediaSaveErrorMessage } from "@/features/media/media-save-error-message";
import { usePendingConversions } from "@/features/media/use-pending-conversions";
import { isConfirmed } from "@/features/sync/is-confirmed";
import { QueryFailure } from "@/features/sync/query-failure";
import { useSaveForm } from "@/features/sync/use-save-form";
import { invalidOf } from "@/lib/form";
import { conflictFailureOf, SubmitStatus } from "@/lib/submit-status";
import { GrenadeLineupMediaFields } from "./grenade-lineup-media-fields";
import { GrenadeLineupPlacementFields } from "./grenade-lineup-placement-fields";
import { GrenadeLineupThrowFields } from "./grenade-lineup-throw-fields";
import { saveGrenadeLineup } from "./save-grenade-lineup";
import { useGrenadeLineupForm } from "./use-grenade-lineup-form";

export function GrenadeLineupFormDialog({
  title,
  description,
  submitLabel,
  initial,
  radars,
  landingSpots,
  requiredData,
  conflict,
  onClose,
  onSave,
}: {
  title: string;
  description: string;
  submitLabel: string;
  initial: GrenadeLineupFields;
  radars: RadarsUppermostFirst;
  landingSpots: ReadonlyArray<LandingSpot>;
  requiredData: ReadonlyArray<QueryResultDetails>;
  conflict: Option.Option<string>;
  onClose: () => void;
  onSave: (grenadeLineup: GrenadeLineupDraft) => Mutation;
}) {
  const descriptionId = useId();
  const { save, saveStatus } = useSaveForm(mediaSaveErrorMessage);
  const { pendingConversions, onConvertingChange } = usePendingConversions();
  const isConverting = pendingConversions > 0;
  const isLoaded = Array.every(requiredData, isConfirmed);
  const readyLabel = isLoaded ? submitLabel : "Loading the Map…";
  const idleLabel = isConverting ? "Converting media…" : readyLabel;
  const conflictFailure = conflictFailureOf({ saveStatus, conflict });
  const isSaving = SubmitStatus.guards.Submitting(saveStatus);
  const canSave = !isSaving && isLoaded && !isConverting && Option.isNone(conflictFailure);
  const form = useGrenadeLineupForm({
    initial,
    onSubmit: (fields) => save(saveGrenadeLineup(fields, onSave), onClose),
  });
  const hasNewFields = useSelector(form.store, ({ values }) => !Equal.equals(values, initial));
  const { close, confirmation } = useDiscardChanges({
    hasChanges: hasNewFields || isConverting,
    isSaving,
    onDiscard: onClose,
  });

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="p-4 pr-12">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSave) {
              void form.handleSubmit();
            }
          }}
        >
          <div
            inert={isSaving}
            className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-4"
          >
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
              <GrenadeLineupPlacementFields
                form={form}
                radars={radars}
                landingSpots={landingSpots}
              />
              <GrenadeLineupThrowFields form={form} />
            </div>
            <GrenadeLineupMediaFields form={form} onConvertingChange={onConvertingChange} />
            <form.Field name="description">
              {(field) => {
                const invalid = invalidOf(field.state.meta);

                return (
                  <Field data-invalid={invalid}>
                    <FieldLabel htmlFor={descriptionId}>Description (optional)</FieldLabel>
                    <MarkdownEditor
                      id={descriptionId}
                      label="Description"
                      defaultValue={field.state.value}
                      placeholder="Tips, timing, and what the Grenade Lineup is for."
                      invalid={invalid}
                      onChange={field.handleChange}
                      onBlur={field.handleBlur}
                    />
                    {invalid && <FieldError errors={field.state.meta.errors} />}
                  </Field>
                );
              }}
            </form.Field>
          </div>
          <div className="flex flex-col gap-3 border-t p-4">
            {Array.map(requiredData, (details, index) => (
              <QueryFailure
                key={index}
                details={details}
                subject="this Map's Radars and Landing Spots"
              />
            ))}
            <SaveDialogFooter
              saveStatus={Option.getOrElse(conflictFailure, () => saveStatus)}
              onClose={close}
              canSave={canSave}
              idleLabel={idleLabel}
            />
          </div>
        </form>
        {confirmation}
      </DialogContent>
    </Dialog>
  );
}
