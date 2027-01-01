import { Schema } from "effect";

export class ServiceUnavailable extends Schema.TaggedError<
  ServiceUnavailable,
  { readonly brand: unique symbol }
>()("ServiceUnavailable", { traceId: Schema.String }, { httpApiStatus: 503 }) {}
