import type { RejectionMessages } from "../rejection-message.ts";

import { mediaNames } from "@cs-grenade/contracts/media-messages";

export const mediaRejectionMessages = {
  WrongUploadKind: ({ expected, actual }) =>
    `The file cannot be attached as a ${mediaNames[expected]} because it was uploaded as a ${mediaNames[actual]}. Upload a ${mediaNames[expected]} and try again.`,
  UploadAlreadyAttached: () =>
    "The file cannot be attached twice. Upload a new copy and try again.",
  UnavailableUpload: () =>
    "The file cannot be attached because it is not in your uploads. Upload the file again and retry.",
} satisfies Partial<RejectionMessages>;
