import { Match, Schema } from "effect";

import { AdmissionError } from "@cs-grenade/contracts/auth";
import { admissionErrorMessage } from "@cs-grenade/contracts/auth-messages";

const CallbackError = Schema.TaggedUnion({
  access_denied: {},
  unable_to_create_user: {},
  UnknownJoinError: {},
});

const JoinError = Schema.Union([AdmissionError, CallbackError]);
export type JoinError = typeof JoinError.Type;

const isJoinError = Schema.is(JoinError);

export const joinErrorOf = (code: string): JoinError => {
  const failure = { _tag: code };
  return isJoinError(failure) ? failure : CallbackError.cases.UnknownJoinError.make({});
};

export const joinErrorMessage = (error: JoinError): string =>
  Match.value(error).pipe(
    Match.tag(
      "access_denied",
      () =>
        "Could not join because Discord access was not granted. Try again and authorize CS-Grenade in Discord.",
    ),
    Match.tag(
      "unable_to_create_user",
      () => "Could not join because the sign-in account could not be created. Try joining again.",
    ),
    Match.tag(
      "UnknownJoinError",
      () => "Could not join with Discord because sign-in stopped for an unknown reason. Try again.",
    ),
    Match.orElse(admissionErrorMessage),
  );
