import type { Schema } from "effect";
import type { HttpClientError, HttpClientResponse } from "effect/http";
import type { UploadError } from "./upload-media";
import type { MutationError } from "@/features/sync/mutation";

import { Match, Option } from "effect";
import { Headers } from "effect/http";

import { uploadErrorMessage } from "@cs-grenade/contracts/media-messages";

import { mutationErrorMessage } from "@/features/sync/mutation-message";
import { askAboutTrace, traceIdHeader } from "@/lib/trace-id";

const unexpectedStatusMessage = ({ status, headers }: HttpClientResponse.HttpClientResponse) => {
  const nextStep = Option.match(Headers.get(headers, traceIdHeader), {
    onNone: () => "Try saving again later.",
    onSome: (traceId) => `Try saving again later, ${askAboutTrace(traceId)}.`,
  });

  return `The upload returned an unexpected HTTP status (${status}). ${nextStep}`;
};

const uploadRequestMessage = (reason: HttpClientError.HttpClientErrorReason) =>
  Match.valueTags(reason, {
    TransportError: () =>
      "Could not confirm the upload because the connection failed. Check your connection and try again.",
    EncodeError: () => "Could not prepare the file for upload. Select the file again.",
    InvalidUrlError: () =>
      "The upload address is invalid. Ask the Owner to check the Instance address.",
    StatusCodeError: ({ response }) => unexpectedStatusMessage(response),
    DecodeError: () =>
      "Could not confirm the upload because the response was unreadable. Try saving again.",
    EmptyBodyError: () =>
      "Could not confirm the upload because the response was empty. Try saving again.",
  });

export const mediaSaveErrorMessage = (
  error: MutationError | Schema.SchemaError | UploadError,
): string =>
  Match.valueTags(error, {
    MutationError: mutationErrorMessage,
    SignInRequired: uploadErrorMessage,
    UploadNotAllowed: uploadErrorMessage,
    MediaTooLarge: uploadErrorMessage,
    UnsupportedMediaType: uploadErrorMessage,
    ServiceUnavailable: ({ traceId }) =>
      `The upload service is unavailable. Try again later, ${askAboutTrace(traceId)}.`,
    HttpClientError: ({ reason }) => uploadRequestMessage(reason),
    SchemaError: () =>
      "Could not save because the data didn't match the expected format. Check the form and try again.",
  });
