import type { HttpClientError } from "effect/http";
import type { UploadError } from "./upload-media";
import type { MutationError } from "@/features/sync/mutation";

import { Match, type Schema } from "effect";

import { uploadErrorMessage } from "@cs-grenade/contracts/media-messages";

import { mutationErrorMessages } from "@/features/sync/mutation-message";

const uploadRequestMessage = (reason: HttpClientError.HttpClientErrorReason) =>
  Match.valueTags(reason, {
    TransportError: () =>
      "Could not confirm the upload because the connection failed. Check your connection and try again.",
    EncodeError: () => "Could not prepare the file for upload. Select the file again.",
    InvalidUrlError: () =>
      "The upload address is invalid. Ask the Owner to check the Instance address.",
    StatusCodeError: ({ response }) =>
      `The upload returned an unexpected HTTP status (${response.status}). Try saving again later.`,
    DecodeError: () =>
      "Could not confirm the upload because the response was unreadable. Try saving again.",
    EmptyBodyError: () =>
      "Could not confirm the upload because the response was empty. Try saving again.",
  });

export const mediaSaveErrorMessage = (
  error: MutationError | Schema.SchemaError | UploadError,
): string =>
  Match.valueTags(error, {
    ...mutationErrorMessages,
    SignInRequired: uploadErrorMessage,
    UploadNotAllowed: uploadErrorMessage,
    MediaTooLarge: uploadErrorMessage,
    UnsupportedMediaType: uploadErrorMessage,
    ServiceUnavailable: () => "The upload service is unavailable. Try again later.",
    HttpClientError: ({ reason }) => uploadRequestMessage(reason),
    SchemaError: () =>
      "Could not save because the data didn't match the expected format. Check the form and try again.",
  });
