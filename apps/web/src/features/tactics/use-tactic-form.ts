import type { TacticFields } from "./tactic-form";

import { useForm } from "@tanstack/react-form";
import { Schema } from "effect";

import { emptyTacticFields, ValidTacticFields } from "./tactic-form";

const validator = Schema.toStandardSchemaV1(Schema.toType(ValidTacticFields));

export function useTacticForm({ onSubmit }: { readonly onSubmit: (fields: TacticFields) => void }) {
  return useForm({
    defaultValues: emptyTacticFields,
    validators: { onChange: validator, onSubmit: validator },
    onSubmit: ({ value }) => onSubmit(value),
  });
}

export type TacticForm = ReturnType<typeof useTacticForm>;
