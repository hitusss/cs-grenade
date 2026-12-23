import type { ReactElement } from "react";
import type { Mutation } from "@/features/sync/mutation";

import { useForm } from "@tanstack/react-form";
import { Array, Option, Schema } from "effect";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from "lucide-react";
import { useState } from "react";

import { maxRadarsPerMap } from "@cs-grenade/contracts/maps";

import { ResetOnOpen } from "@/components/reset-on-open";
import { SaveDialogFooter } from "@/components/save-dialog-footer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ImagePicker } from "@/features/media/image-picker";
import { withMediaSaveStatus } from "@/features/media/save-error-message";
import { usePendingConversions } from "@/features/media/use-pending-conversions";
import { useSaveForm } from "@/hooks/use-save-form";
import { invalidOf } from "@/lib/form";
import { conflictFailureOf } from "@/lib/submit-status";
import { MapFields, newRadar } from "./map-form";
import { saveMap, type SavedMap } from "./save-map";

const validator = Schema.toStandardSchemaV1(MapFields);

export function MapFormDialog({
  title,
  description,
  submitLabel,
  trigger,
  initial,
  conflict = Option.none(),
  onOpen,
  onSave,
}: {
  title: string;
  description: string;
  submitLabel: string;
  trigger: ReactElement;
  initial: () => MapFields;
  conflict?: Option.Option<string>;
  onOpen?: () => void;
  onSave: (map: SavedMap) => Mutation;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          onOpen?.();
        }

        setOpen(nextOpen);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <ResetOnOpen open={open}>
          {() => (
            <MapForm
              initial={initial}
              conflict={conflict}
              submitLabel={submitLabel}
              onClose={() => setOpen(false)}
              onSave={onSave}
            />
          )}
        </ResetOnOpen>
      </DialogContent>
    </Dialog>
  );
}

function MapForm({
  initial,
  conflict,
  submitLabel,
  onClose,
  onSave,
}: {
  initial: () => MapFields;
  conflict: Option.Option<string>;
  submitLabel: string;
  onClose: () => void;
  onSave: (map: SavedMap) => Mutation;
}) {
  const { save, saveStatus } = useSaveForm(
    withMediaSaveStatus,
    "Saving the Map stopped unexpectedly. Check whether it was saved before trying again.",
  );
  const { pendingConversions, onConvertingChange } = usePendingConversions();
  const isConverting = pendingConversions > 0;
  const idleLabel = isConverting ? "Converting images…" : submitLabel;
  const conflictFailure = conflictFailureOf({ saveStatus, conflict });
  const canSave = !isConverting && Option.isNone(conflictFailure);
  const [defaultValues] = useState(initial);
  const form = useForm({
    defaultValues,
    validators: { onChange: validator, onSubmit: validator },
    onSubmit: ({ value }) => save(saveMap(value, onSave), onClose),
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) {
          void form.handleSubmit();
        }
      }}
    >
      <FieldGroup>
        <form.Field name="name">
          {(field) => {
            const invalid = invalidOf(field.state.meta);
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor={field.name}>Name</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  placeholder="Mirage"
                  autoComplete="off"
                  value={field.state.value}
                  aria-invalid={invalid}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
                {invalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            );
          }}
        </form.Field>
        <form.Field name="logo">
          {(field) => {
            const invalid = invalidOf(field.state.meta);
            return (
              <Field data-invalid={invalid}>
                <FieldLabel>Logo</FieldLabel>
                <ImagePicker
                  kind="mapLogo"
                  label="Logo"
                  value={field.state.value}
                  invalid={invalid}
                  onBlur={field.handleBlur}
                  onConvertingChange={onConvertingChange}
                  onChange={(image) => {
                    field.handleChange(image);
                    field.handleBlur();
                  }}
                />
                {invalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            );
          }}
        </form.Field>
        <form.Field name="radars" mode="array">
          {(radars) => (
            <FieldSet>
              <FieldLegend>Radars</FieldLegend>
              <FieldDescription>
                Top-down images of the Map. Add one per floor, upper floors first, for Maps such as
                Nuke.
              </FieldDescription>
              <ol className="flex flex-col gap-3">
                {Array.map(radars.state.value, (radar, index) => (
                  <li
                    key={radar.id}
                    aria-label={`Radar ${index + 1}`}
                    className="flex flex-col gap-3 rounded-lg border border-border p-3"
                  >
                    <div className="flex items-start gap-2">
                      <form.Field name={`radars[${index}].name`}>
                        {(field) => {
                          const invalid = invalidOf(field.state.meta);
                          return (
                            <Field data-invalid={invalid} className="flex-1">
                              <FieldLabel htmlFor={`radar-${radar.id}-name`} className="sr-only">
                                Radar {index + 1} name
                              </FieldLabel>
                              <Input
                                id={`radar-${radar.id}-name`}
                                placeholder="Upper"
                                autoComplete="off"
                                value={field.state.value}
                                aria-invalid={invalid}
                                onBlur={field.handleBlur}
                                onChange={(event) => field.handleChange(event.target.value)}
                              />
                              {invalid && <FieldError errors={field.state.meta.errors} />}
                            </Field>
                          );
                        }}
                      </form.Field>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Move Radar ${index + 1} up`}
                        disabled={index === 0}
                        onClick={() => radars.moveValue(index, index - 1)}
                      >
                        <ArrowUpIcon />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Move Radar ${index + 1} down`}
                        disabled={index === radars.state.value.length - 1}
                        onClick={() => radars.moveValue(index, index + 1)}
                      >
                        <ArrowDownIcon />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove Radar ${index + 1}`}
                        disabled={radars.state.value.length === 1}
                        onClick={() => radars.removeValue(index)}
                      >
                        <TrashIcon />
                      </Button>
                    </div>
                    <form.Field name={`radars[${index}].image`}>
                      {(field) => {
                        const invalid = invalidOf(field.state.meta);
                        return (
                          <Field data-invalid={invalid}>
                            <ImagePicker
                              kind="radar"
                              label={`Radar ${index + 1} image`}
                              value={field.state.value}
                              invalid={invalid}
                              onBlur={field.handleBlur}
                              onConvertingChange={onConvertingChange}
                              onChange={(image) => {
                                field.handleChange(image);
                                field.handleBlur();
                              }}
                            />
                            {invalid && <FieldError errors={field.state.meta.errors} />}
                          </Field>
                        );
                      }}
                    </form.Field>
                  </li>
                ))}
              </ol>
              {!radars.state.meta.isValid && <FieldError errors={radars.state.meta.errors} />}
              <Button
                type="button"
                variant="outline"
                className="self-start"
                disabled={radars.state.value.length >= maxRadarsPerMap}
                onClick={() => radars.pushValue(newRadar(""))}
              >
                <PlusIcon /> Add Radar
              </Button>
            </FieldSet>
          )}
        </form.Field>
      </FieldGroup>
      <SaveDialogFooter
        saveStatus={Option.getOrElse(conflictFailure, () => saveStatus)}
        onClose={onClose}
        canSave={canSave}
        idleLabel={idleLabel}
      />
    </form>
  );
}
