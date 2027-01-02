import { Schema } from "effect";

import { MediaKind } from "./media.ts";

export const browserTelemetryPath = "/api/telemetry/browser";
export const maxBrowserEvents = 16;
export const maxExceptionFrames = 3;

const durationMillis = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 3_600_000 }));

export const Page = Schema.Literals([
  "/",
  "/setup",
  "/grenade-lineups",
  "/invite/$secret",
  "/maps",
  "/maps/$mapId",
  "/members/$memberId",
  "/settings/invites",
  "/settings/members",
  "/settings/roles",
  "/tactics",
  "/tactics/$tacticId",
  "/tactics/new",
  "unmatched",
]);
export type Page = typeof Page.Type;

export const ExceptionName = Schema.Literals([
  "Error",
  "AggregateError",
  "EvalError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "URIError",
  "AbortError",
  "DataCloneError",
  "InvalidStateError",
  "NetworkError",
  "NotAllowedError",
  "NotFoundError",
  "NotSupportedError",
  "QuotaExceededError",
  "SecurityError",
  "TimeoutError",
  "other",
]);
export type ExceptionName = typeof ExceptionName.Type;

export const ExceptionKind = Schema.Literals(["error", "rejection", "react"]);
export type ExceptionKind = typeof ExceptionKind.Type;

const scriptFrame = /^[\w.-]{1,80}\.js:\d{1,7}:\d{1,7}$/;

export const ScriptFrame = Schema.String.check(Schema.isPattern(scriptFrame));
export type ScriptFrame = typeof ScriptFrame.Type;

const webVitals = [
  Schema.Struct({ type: Schema.tag("LCP"), page: Page, value: durationMillis }),
  Schema.Struct({ type: Schema.tag("INP"), page: Page, value: durationMillis }),
  Schema.Struct({
    type: Schema.tag("CLS"),
    page: Page,
    value: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  }),
] as const;

const exception = Schema.Struct({
  type: Schema.tag("exception"),
  kind: ExceptionKind,
  name: ExceptionName,
  page: Page,
  frames: Schema.Array(ScriptFrame).check(Schema.isMaxLength(maxExceptionFrames)),
});

export const SyncPhase = Schema.Literals(["initial", "reconnect"]);
export type SyncPhase = typeof SyncPhase.Type;

export const MutationPhase = Schema.Literals(["client", "server"]);
export type MutationPhase = typeof MutationPhase.Type;

const syncEvents = [
  Schema.Struct({
    type: Schema.tag("mutation"),
    reason: Schema.Literals([
      "SubmissionFailed",
      "WorkflowCrashed",
      "Refused",
      "MutatorFailed",
      "SyncFailed",
      "ConfirmationFailed",
    ]),
    phase: MutationPhase,
  }),
  Schema.Struct({
    type: Schema.tag("sync"),
    phase: SyncPhase,
    durationMillis,
  }),
  Schema.Struct({
    type: Schema.tag("syncAbandoned"),
    phase: SyncPhase,
    durationMillis,
  }),
] as const;

const MediaInitiator = Schema.Literals(["img", "fetch", "video"]);

export const ConversionFormat = Schema.Literals(["mp4", "webp"]);
export type ConversionFormat = typeof ConversionFormat.Type;

export const ConversionFailure = Schema.Literals([
  "UnsupportedImage",
  "ImageTooLarge",
  "ImageConversionFailed",
  "CanvasUnavailable",
  "ImageReadFailed",
  "ImageDecodeFailed",
  "WebpEncoderUnavailable",
  "UnsupportedVideo",
  "VideoTooLarge",
  "VideoEncodingUnavailable",
  "VideoConversionFailed",
  "VideoReadFailed",
  "VideoConverterUnavailable",
  "VideoInitializationFailed",
  "VideoTrackUnavailable",
  "VideoOutputMissing",
]);
export type ConversionFailure = typeof ConversionFailure.Type;

const UploadFailure = Schema.Literals([
  "SignInRequired",
  "UploadNotAllowed",
  "MediaTooLarge",
  "ContentTypeNotAllowed",
  "UnrecognizedMediaType",
  "MediaTypeNotAllowed",
  "UnusableSvg",
  "ServiceUnavailable",
  "SchemaError",
  "TransportError",
  "EncodeError",
  "InvalidUrlError",
  "StatusCodeError",
  "DecodeError",
  "EmptyBodyError",
]);

const mediaEvents = [
  Schema.Struct({
    type: Schema.tag("media"),
    initiator: MediaInitiator,
    durationMillis,
  }),
  Schema.Struct({ type: Schema.tag("mediaFailure"), initiator: MediaInitiator }),
  Schema.Struct({
    type: Schema.tag("conversion"),
    format: ConversionFormat,
    durationMillis,
  }),
  Schema.Struct({
    type: Schema.tag("conversionFailure"),
    format: ConversionFormat,
    reason: ConversionFailure,
  }),
  Schema.Struct({
    type: Schema.tag("uploadFailure"),
    kind: MediaKind,
    reason: UploadFailure,
  }),
] as const;

export const BrowserEvent = Schema.Union([
  ...webVitals,
  exception,
  ...syncEvents,
  ...mediaEvents,
]).pipe(Schema.toTaggedUnion("type"));
export type BrowserEvent = typeof BrowserEvent.Type;

export const BrowserBatch = Schema.fromJsonString(
  Schema.Array(BrowserEvent).check(Schema.isBetweenLength(1, maxBrowserEvents)),
);
