import type { RejectionMessages } from "../rejection-message.ts";

export const ownershipRejectionMessages = {
  OwnershipRequired: () =>
    "The Ownership Transfer failed because only the Owner can start it. Check who owns this Installation and have that Member start the transfer.",
} satisfies Partial<RejectionMessages>;
