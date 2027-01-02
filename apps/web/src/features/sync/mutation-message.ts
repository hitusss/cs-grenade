import type { MutationError } from "./mutation";

import { rejectionMessage } from "@cs-grenade/sync";

import { MutationFailure } from "./mutation";

export const mutationErrorMessage = ({ reason }: MutationError): string =>
  MutationFailure.match(reason, {
    SubmissionFailed: () =>
      "An unexpected error interrupted sending your changes. Check whether your changes were saved.",
    WorkflowCrashed: () =>
      "An unexpected error interrupted saving. Check whether your changes were saved.",
    Refused: ({ rejection }) => rejectionMessage(rejection),
    MutatorFailed: ({ phase }) =>
      phase === "client"
        ? "Your changes could not be applied on this device. Check the data and try again."
        : "The server rejected the changes. Review the latest data before trying again.",
    SyncFailed: ({ phase }) =>
      phase === "client"
        ? "An unexpected error interrupted saving on this device. Check whether your changes were saved."
        : "An unexpected error interrupted saving on the server. Check whether your changes were saved.",
    ConfirmationFailed: ({ phase }) =>
      phase === "client"
        ? "This device could not confirm your changes. Check whether your changes were saved."
        : "The server could not confirm your changes. Check whether your changes were saved.",
  });
