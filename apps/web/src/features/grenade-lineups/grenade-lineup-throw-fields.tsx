import type { GrenadeLineupForm } from "./use-grenade-lineup-form";

import { useSelector } from "@tanstack/react-form";
import { Array } from "effect";
import { useId } from "react";

import { mouseButtons, movements } from "@cs-grenade/contracts/grenade-lineups";

import { SegmentedControl } from "@/components/segmented-control";
import { TextField } from "@/components/text-field";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { GrenadePicker } from "@/features/grenades/grenade-picker";
import { SidePicker } from "@/features/sides/side-picker";
import { invalidOf } from "@/lib/form";
import { otherMovementErrorMessage } from "./grenade-lineup-form";
import { mouseButtonLabels, movementLabels } from "./labels";

export function GrenadeLineupThrowFields({ form }: { form: GrenadeLineupForm }) {
  const jumpThrowId = useId();
  const otherMovementInvalid = useSelector(form.store, ({ values }) => {
    const meta = form.getFieldMeta("otherMovement");

    return values.movement === "other" && meta !== undefined && invalidOf(meta);
  });

  return (
    <FieldGroup>
      <form.Field name="name">
        {(field) => (
          <TextField
            label="Name"
            placeholder="Window from T spawn"
            value={field.state.value}
            meta={field.state.meta}
            onBlur={field.handleBlur}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <div className="flex flex-wrap gap-6">
        <form.Field name="side">
          {(field) => <SidePicker value={field.state.value} onChange={field.handleChange} />}
        </form.Field>
        <form.Field name="grenade">
          {(field) => <GrenadePicker value={field.state.value} onChange={field.handleChange} />}
        </form.Field>
      </div>
      <form.Field name="mouseButton">
        {(field) => (
          <Field>
            <FieldLabel>Mouse Button</FieldLabel>
            <SegmentedControl
              label="Mouse Button"
              options={mouseButtons}
              labels={mouseButtonLabels}
              value={field.state.value}
              onChange={field.handleChange}
              appearance="labels"
            />
          </Field>
        )}
      </form.Field>
      <form.Field name="movement">
        {(field) => (
          <Field data-invalid={otherMovementInvalid}>
            <FieldLabel>Movement</FieldLabel>
            <SegmentedControl
              label="Movement"
              options={movements}
              labels={movementLabels}
              value={field.state.value}
              onChange={field.handleChange}
              appearance="labels"
            />
            {field.state.value === "other" && (
              <form.Field
                name="otherMovement"
                validators={{
                  onChange: ({ value }) => otherMovementErrorMessage(value),
                  onSubmit: ({ value }) => otherMovementErrorMessage(value),
                }}
              >
                {(otherField) => {
                  const invalid = invalidOf(otherField.state.meta);

                  return (
                    <>
                      <Input
                        aria-label="Describe the Movement"
                        placeholder="Such as crouch-jumping"
                        autoComplete="off"
                        autoFocus
                        value={otherField.state.value}
                        aria-invalid={invalid}
                        onBlur={otherField.handleBlur}
                        onChange={(event) => otherField.handleChange(event.target.value)}
                      />
                      {invalid && (
                        <FieldError
                          errors={Array.map(otherField.state.meta.errors, (error) =>
                            typeof error === "string" ? { message: error } : error,
                          )}
                        />
                      )}
                    </>
                  );
                }}
              </form.Field>
            )}
          </Field>
        )}
      </form.Field>
      <form.Field name="jumpThrow">
        {(field) => (
          <Field orientation="horizontal" className="w-auto">
            <Switch
              id={jumpThrowId}
              checked={field.state.value}
              onCheckedChange={(checked) => field.handleChange(checked)}
            />
            <FieldLabel htmlFor={jumpThrowId}>Jump Throw</FieldLabel>
          </Field>
        )}
      </form.Field>
      <form.Field name="airTime">
        {(field) => (
          <TextField
            label="Air Time in seconds (optional)"
            inputMode="decimal"
            placeholder="1.5"
            value={field.state.value}
            meta={field.state.meta}
            onBlur={field.handleBlur}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
    </FieldGroup>
  );
}
