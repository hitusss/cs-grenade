import type { MutationError } from "./mutation";

import { Effect, Match, Option } from "effect";

import { rejectionMessage } from "@cs-grenade/sync";

import { submitFailed } from "@/lib/submit-status";

export const mutationErrorMessage = (failure: MutationError): string =>
  Match.valueTags(failure, {
    MutationSubmissionError: () =>
      "An unexpected error interrupted sending your changes. Check whether your changes were saved.",
    MutationDefect: () =>
      "An unexpected error interrupted saving. Check whether your changes were saved.",
    MutationClientError: ({ reason }) =>
      Option.match(reason, {
        onNone: () =>
          "Your changes could not be applied on this device. Check the data and try again.",
        onSome: rejectionMessage,
      }),
    MutationServerError: ({ reason }) =>
      Option.match(reason, {
        onNone: () =>
          "The server rejected the changes. Review the latest data before trying again.",
        onSome: rejectionMessage,
      }),
    MutationSyncError: ({ phase }) =>
      phase === "client"
        ? "An unexpected error interrupted saving on this device. Check whether your changes were saved."
        : "An unexpected error interrupted saving on the server. Check whether your changes were saved.",
    MutationTransportError: ({ phase }) =>
      phase === "client"
        ? "This device could not confirm your changes. Check whether your changes were saved."
        : "The server could not confirm your changes. Check whether your changes were saved.",
  });

const mutationFailed = (failure: MutationError) =>
  Effect.succeed(submitFailed(mutationErrorMessage(failure)));

export const mutationFailureHandlers = {
  MutationSubmissionError: mutationFailed,
  MutationDefect: mutationFailed,
  MutationClientError: mutationFailed,
  MutationServerError: mutationFailed,
  MutationSyncError: mutationFailed,
  MutationTransportError: mutationFailed,
};
