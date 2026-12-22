import type { MutationError } from "./mutation";

import { Effect, Match, Option } from "effect";

import { rejectionMessage } from "@cs-grenade/sync";

import { submitFailed } from "@/lib/submit-status";

export const mutationErrorMessage = (failure: MutationError): string =>
  Match.valueTags(failure, {
    MutationSubmissionError: () =>
      "An unexpected error in the sync client interrupted submission. Check whether your changes were saved.",
    MutationDefect: () =>
      "An unexpected error interrupted saving. Check whether your changes were saved.",
    MutationClientError: ({ reason }) =>
      Option.match(reason, {
        onNone: () => "The local sync client rejected the changes. Check the data and try again.",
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
        ? "An internal sync error interrupted local processing. Check whether your changes were saved."
        : "An internal sync error interrupted server processing. Check whether your changes were saved.",
    MutationTransportError: ({ phase }) =>
      phase === "client"
        ? "Local sync stopped before confirming your changes. Check whether your changes were saved."
        : "Server sync stopped before confirming your changes. Check whether your changes were saved.",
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
