import * as Schema from "effect/Schema";

export class MutationRejected extends Schema.TaggedError<
  MutationRejected,
  { readonly brand: unique symbol }
>()("MutationRejected", {
  message: Schema.String,
}) {}

export const reject = (message: string): never => {
  throw new MutationRejected({ message });
};
