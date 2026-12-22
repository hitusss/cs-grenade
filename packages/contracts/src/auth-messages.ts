import { AdmissionError } from "./auth.ts";
import { invalidInviteMessage } from "./invites-messages.ts";

export const admissionErrorMessage = (error: AdmissionError): string =>
  AdmissionError.match(error, {
    INVITE_REQUIRED: () => "Could not join without an Invite. Open an Invite link and try again.",
    ADMISSION_INVALID: () =>
      "Could not join because the sign-up request was incomplete or invalid. Reopen the original Invite or Setup link and try again.",
    INVITE_INVALID: () => invalidInviteMessage,
    SETUP_CLAIMED: () =>
      "Setup could not continue because CS-Grenade already has an Owner. Use an Invite link to join instead.",
    SETUP_TOKEN_INVALID: () =>
      "Setup could not continue because the Setup link is invalid. Try again with the link printed when CS-Grenade was deployed.",
  });
