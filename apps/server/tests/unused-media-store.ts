import { Layer } from "effect";

import { MediaStore, mediaStoreFromBucket } from "@/features/media/media-store";

const unexpectedReadOrWrite = () =>
  Promise.reject(
    new Error(
      "This test unexpectedly accessed the media bucket. Provide a media store fixture if the test needs storage.",
    ),
  );

export const unusedMediaStore = Layer.succeed(
  MediaStore,
  mediaStoreFromBucket({
    put: unexpectedReadOrWrite,
    get: unexpectedReadOrWrite,
    head: unexpectedReadOrWrite,
    delete: unexpectedReadOrWrite,
  }),
);
