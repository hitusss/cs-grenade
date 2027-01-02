import type { GrenadeLineupFields } from "./grenade-lineup-form";

import { useForm } from "@tanstack/react-form";
import { Schema } from "effect";

import { ValidGrenadeLineupFields } from "./grenade-lineup-form";

const validator = Schema.toStandardSchemaV1(Schema.toType(ValidGrenadeLineupFields));

export function useGrenadeLineupForm({
  initial,
  onSubmit,
}: {
  readonly initial: GrenadeLineupFields;
  readonly onSubmit: (fields: GrenadeLineupFields) => void;
}) {
  return useForm({
    defaultValues: initial,
    validators: { onChange: validator, onSubmit: validator },
    onSubmit: ({ value }) => onSubmit(value),
  });
}

export type GrenadeLineupForm = ReturnType<typeof useGrenadeLineupForm>;
