import { grenadeLineupRejectionMessages } from "./grenade-lineups/rejection-messages.ts";
import { inviteRejectionMessages } from "./invites/rejection-messages.ts";
import { mapRejectionMessages } from "./maps/rejection-messages.ts";
import { mediaRejectionMessages } from "./media/rejection-messages.ts";
import { memberRejectionMessages } from "./members/rejection-messages.ts";
import { ownershipRejectionMessages } from "./ownership/rejection-messages.ts";
import { Rejection } from "./rejection.ts";
import { roleRejectionMessages } from "./roles/rejection-messages.ts";
import { tacticRejectionMessages } from "./tactics/rejection-messages.ts";

export type RejectionMessages = {
  readonly [Tag in keyof typeof Rejection.cases]: (
    reason: (typeof Rejection.cases)[Tag]["Type"],
  ) => string;
};

const rejectionMessages = {
  ...grenadeLineupRejectionMessages,
  ...inviteRejectionMessages,
  ...roleRejectionMessages,
  ...mapRejectionMessages,
  ...tacticRejectionMessages,
  ...memberRejectionMessages,
  ...ownershipRejectionMessages,
  ...mediaRejectionMessages,
} satisfies RejectionMessages;

export const rejectionMessage = (reason: Rejection): string =>
  Rejection.match(reason, rejectionMessages);
