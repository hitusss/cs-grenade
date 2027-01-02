import type { Map } from "@cs-grenade/sync";
import type { TacticForm } from "./use-tactic-form";
import type { Mentions } from "@/components/markdown/mentions";

import { useId } from "react";

import { MarkdownEditor } from "@/components/markdown/markdown";
import { TextField } from "@/components/text-field";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { mapChoicesOf } from "@/features/maps/map-choices";
import { MapPicker } from "@/features/maps/map-picker";
import { SidePicker } from "@/features/sides/side-picker";
import { invalidOf } from "@/lib/form";

export function TacticFormFields({
  form,
  formId,
  title,
  maps,
  isNew,
  hasMapContent,
  mentions,
  canSave,
}: {
  form: TacticForm;
  formId: string;
  title: string;
  maps: ReadonlyArray<Map>;
  isNew: boolean;
  hasMapContent: boolean;
  mentions: Mentions;
  canSave: boolean;
}) {
  const descriptionId = useId();

  return (
    <form
      id={formId}
      noValidate
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) {
          void form.handleSubmit();
        }
      }}
    >
      <h1 className="text-2xl font-bold wrap-anywhere">{title}</h1>
      <form.Field name="name">
        {(field) => (
          <TextField
            label="Name"
            labelClassName="text-sm font-semibold"
            inputClassName="h-10"
            placeholder="B execute"
            value={field.state.value}
            meta={field.state.meta}
            onBlur={field.handleBlur}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <div className="flex flex-wrap items-end gap-3">
        <form.Field name="mapId">
          {(field) => (
            <MapPicker
              maps={mapChoicesOf(maps)}
              value={field.state.value}
              disabled={!isNew || hasMapContent}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="side">
          {(field) => <SidePicker value={field.state.value} onChange={field.handleChange} />}
        </form.Field>
      </div>
      {isNew && hasMapContent && (
        <FieldDescription>
          Remove Drawings and linked Grenade Lineups to change the Map.
        </FieldDescription>
      )}
      <form.Field name="description">
        {(field) => {
          const invalid = invalidOf(field.state.meta);

          return (
            <Field data-invalid={invalid}>
              <FieldLabel htmlFor={descriptionId} className="text-sm font-semibold">
                Description (optional)
              </FieldLabel>
              <MarkdownEditor
                id={descriptionId}
                className="[&_[contenteditable]]:min-h-96"
                label="Description"
                defaultValue={field.state.value}
                placeholder="Describe the round…"
                mentions={mentions}
                invalid={invalid}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
              />
              <FieldDescription>
                Type @ to mention a Grenade Lineup by name and show it on the Radar.
              </FieldDescription>
              {invalid && <FieldError errors={field.state.meta.errors} />}
            </Field>
          );
        }}
      </form.Field>
    </form>
  );
}
