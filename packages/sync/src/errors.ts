import { Schema } from "effect";

import { Rejection } from "./rejection.ts";

export class SyncOperationError extends Schema.TaggedError<
  SyncOperationError,
  { readonly brand: unique symbol }
>()("SyncOperationError", {
  operation: Schema.String,
  cause: Schema.Defect(),
}) {}

export const syncOperationErrors = {
  [SyncOperationError.identifier]: "sync",
} as const;

export class MutationRejected extends Schema.TaggedError<
  MutationRejected,
  { readonly brand: unique symbol }
>()("MutationRejected", {
  reason: Rejection,
}) {
  // Zero sends a thrown error's `details` to the client as the application error's details:
  // @rocicorp/zero/out/shared/src/error.js
  get details(): Rejection {
    return this.reason;
  }
}
