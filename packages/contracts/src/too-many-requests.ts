import { Schema } from "effect";

export class TooManyRequests extends Schema.TaggedError<
  TooManyRequests,
  { readonly brand: unique symbol }
>()("TooManyRequests", {}, { httpApiStatus: 429 }) {}
