import type { ReactElement } from "react";
import type { Mutation } from "@/features/sync/mutation";

import { useForm } from "@tanstack/react-form";
import { Schema } from "effect";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from "lucide-react";
import { useState } from "react";

import { maxRadarsPerMap } from "@cs-grenade/contracts/maps";

import { ResetOnOpen } from "@/components/reset-on-open";
import { Button } from "@/components/ui/button";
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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ImagePicker } from "@/features/media/image-picker";
import { usePendingConversions } from "@/features/media/use-pending-conversions";
import { useSaveForm } from "@/features/media/use-save-form";
import { MapFields, newRadar, saveMap, type SavedMap } from "./map-form";

const validator = Schema.toStandardSchemaV1(MapFields);

export function MapFormDialog({
  title,
  description,
  submitLabel,
  trigger,
  initial,
  onSave,
}: {
  title: string;
  description: string;
  submitLabel: string;
  trigger: ReactElement;
  initial: () => MapFields;
  onSave: (map: SavedMap) => Mutation;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <ResetOnOpen open={open}>
          {() => (
            <MapForm
              initial={initial()}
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
  submitLabel,
  onClose,
  onSave,
}: {
  initial: MapFields;
  submitLabel: string;
  onClose: () => void;
  onSave: (map: SavedMap) => Mutation;
}) {
  const { save, saveError } = useSaveForm("Could not upload the images. Try again.");
  const { pendingConversions, onConvertingChange } = usePendingConversions();
  const canSave = pendingConversions === 0;
  const form = useForm({
    defaultValues: initial,
    validators: { onChange: validator, onSubmit: validator },
    onSubmit: async ({ value }) => {
      if (await save(saveMap(value, onSave))) onClose();
    },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) void form.handleSubmit();
      }}
    >
      <FieldGroup>
        <form.Field name="name">
          {(field) => {
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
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
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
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
                {radars.state.value.map((radar, index) => (
                  <li
                    key={radar.id}
                    aria-label={`Radar ${index + 1}`}
                    className="flex flex-col gap-3 rounded-lg border border-border p-3"
                  >
                    <div className="flex items-start gap-2">
                      <form.Field name={`radars[${index}].name`}>
                        {(field) => {
                          const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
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
                        const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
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
      {saveError !== undefined && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {saveError}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <Button type="submit" disabled={isSubmitting || !canSave}>
              {isSubmitting ? "Saving…" : !canSave ? "Converting images…" : submitLabel}
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  );
}
