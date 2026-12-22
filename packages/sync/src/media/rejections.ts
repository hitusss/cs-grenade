import { Schema } from "effect";

import { MediaKind } from "@cs-grenade/contracts/media";

export const mediaRejections = {
  WrongUploadKind: { mediaId: Schema.String, expected: MediaKind, actual: MediaKind },
  UploadAlreadyAttached: { mediaId: Schema.String, expected: Schema.optionalKey(MediaKind) },
  UnavailableUpload: { mediaId: Schema.String, expected: Schema.optionalKey(MediaKind) },
};
