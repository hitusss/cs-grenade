import type { ComponentProps } from "react";

import { useId } from "react";

import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { invalidOf } from "@/lib/form";

interface TextFieldMeta {
  readonly isTouched: boolean;
  readonly isValid: boolean;
  readonly errors: NonNullable<ComponentProps<typeof FieldError>["errors"]>;
}

interface TextFieldProps extends Omit<
  ComponentProps<typeof Input>,
  "id" | "value" | "onChange" | "aria-invalid"
> {
  label: string;
  value: string;
  meta: TextFieldMeta;
  onChange: (value: string) => void;
  labelClassName?: string;
  inputClassName?: string;
}

export function TextField({
  label,
  meta,
  onChange,
  className,
  labelClassName,
  inputClassName,
  ...input
}: TextFieldProps) {
  const id = useId();
  const invalid = invalidOf(meta);

  return (
    <Field data-invalid={invalid} className={className}>
      <FieldLabel htmlFor={id} className={labelClassName}>
        {label}
      </FieldLabel>
      <Input
        {...input}
        id={id}
        autoComplete="off"
        className={inputClassName}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
      />
      {invalid && <FieldError errors={meta.errors} />}
    </Field>
  );
}
