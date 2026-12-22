import { Schema } from "effect";

export const ownershipRejections = {
  OwnershipRequired: { userId: Schema.String },
};
