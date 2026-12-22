import type { UploadRefusal } from "@cs-grenade/contracts/media-messages";
import type { HttpClientError } from "effect/http";
import type { UploadError } from "./upload-media";
import type { MutationError } from "@/features/sync/mutation";
import type { ApiClient } from "@/lib/api";

import { Effect, Match, type Schema } from "effect";

import { uploadErrorMessage } from "@cs-grenade/contracts/media-messages";

import { mutationFailureHandlers } from "@/features/sync/mutation-message";
import { submitFailed } from "@/lib/submit-status";

type SaveError = MutationError | Schema.SchemaError | UploadError;

const uploadFailed = (error: UploadRefusal) =>
  Effect.succeed(submitFailed(uploadErrorMessage(error)));

const uploadRequestMessage = (reason: HttpClientError.HttpClientErrorReason) =>
  Match.valueTags(reason, {
    TransportError: () =>
      "Could not confirm the upload because the connection failed. Check your connection and try again.",
    EncodeError: () => "Could not prepare the file for upload. Select the file again.",
    InvalidUrlError: () =>
      "The upload address is invalid. Ask the Owner to check the Installation address.",
    StatusCodeError: ({ response }) =>
      `The upload returned an unexpected HTTP status (${response.status}). Try saving again later.`,
    DecodeError: () =>
      "Could not confirm the upload because the response was unreadable. Try saving again.",
    EmptyBodyError: () =>
      "Could not confirm the upload because the response was empty. Try saving again.",
  });

export const withMediaSaveStatus = (workflow: Effect.Effect<void, SaveError, ApiClient>) =>
  Effect.catchTags(workflow, {
    ...mutationFailureHandlers,
    SignInRequired: uploadFailed,
    UploadNotAllowed: uploadFailed,
    MediaTooLarge: uploadFailed,
    UnsupportedMediaType: uploadFailed,
    ServiceUnavailable: () =>
      Effect.succeed(submitFailed("The upload service is unavailable. Try again later.")),
    HttpClientError: ({ reason }) => Effect.succeed(submitFailed(uploadRequestMessage(reason))),
    SchemaError: () =>
      Effect.succeed(
        submitFailed(
          "Could not save because the data didn't match the expected format. Check the form and try again.",
        ),
      ),
  });
