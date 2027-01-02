import type { RejectionMessages } from "../rejection-message.ts";

import { mediaLabels } from "@cs-grenade/contracts/media-messages";

export const mediaRejectionMessages = {
  WrongUploadKind: ({ expected, actual }) =>
    `The file can't be attached as a ${mediaLabels[expected]} because it was uploaded as a ${mediaLabels[actual]}. Upload a ${mediaLabels[expected]} and try again.`,
  UploadAlreadyAttached: () => "The file can't be attached twice. Upload a new copy and try again.",
  UnavailableUpload: () =>
    "The file can't be attached because it isn't in your uploads. Upload the file again and retry.",
} satisfies Partial<RejectionMessages>;
