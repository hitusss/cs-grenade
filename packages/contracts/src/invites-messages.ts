import type { InviteNotFound } from "./invites.ts";

import { Match } from "effect";

export const invalidInviteMessage =
  "This Invite is invalid. It may have expired, been revoked or already been used. Try again with a new Invite link from a Member.";

export const inviteErrorMessage = (error: InviteNotFound): string =>
  Match.valueTags(error, {
    InviteNotFound: () => invalidInviteMessage,
  });
