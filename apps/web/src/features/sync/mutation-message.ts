import type {
  MutationClientError,
  MutationError,
  MutationServerError,
  MutationSyncError,
  MutationTransportError,
} from "./mutation";

import { Effect, Match, Option } from "effect";

import { rejectionMessage } from "@cs-grenade/sync";

import { submitFailed } from "@/lib/submit-status";

export const mutationErrorMessages = {
  MutationSubmissionError: () =>
    "An unexpected error interrupted sending your changes. Check whether your changes were saved.",
  MutationDefect: () =>
    "An unexpected error interrupted saving. Check whether your changes were saved.",
  MutationClientError: ({ reason }: MutationClientError) =>
    Option.match(reason, {
      onNone: () =>
        "Your changes could not be applied on this device. Check the data and try again.",
      onSome: rejectionMessage,
    }),
  MutationServerError: ({ reason }: MutationServerError) =>
    Option.match(reason, {
      onNone: () => "The server rejected the changes. Review the latest data before trying again.",
      onSome: rejectionMessage,
    }),
  MutationSyncError: ({ phase }: MutationSyncError) =>
    phase === "client"
      ? "An unexpected error interrupted saving on this device. Check whether your changes were saved."
      : "An unexpected error interrupted saving on the server. Check whether your changes were saved.",
  MutationTransportError: ({ phase }: MutationTransportError) =>
    phase === "client"
      ? "This device could not confirm your changes. Check whether your changes were saved."
      : "The server could not confirm your changes. Check whether your changes were saved.",
};

export const mutationErrorMessage = (failure: MutationError): string =>
  Match.valueTags(failure, mutationErrorMessages);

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
