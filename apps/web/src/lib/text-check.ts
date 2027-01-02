import { Schema } from "effect";

export const checkText = (
  schema: Schema.Codec<string>,
  messages: { readonly empty?: string; readonly invalid: string },
) => {
  const isValid = Schema.is(schema);

  return (typed: string): true | string => {
    const trimmed = typed.trim();
    if (trimmed === "") {
      return messages.empty ?? true;
    }

    return isValid(trimmed) || messages.invalid;
  };
};

export const checkName = (
  subject: string,
  { schema, maxLength }: { readonly schema: Schema.Codec<string>; readonly maxLength: number },
) =>
  checkText(schema, {
    empty: `The ${subject} name is missing. Enter a name.`,
    invalid: `The ${subject} name is too long. Shorten it to ${maxLength} characters or fewer.`,
  });
