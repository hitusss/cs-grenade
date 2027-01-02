import { Deferred, Effect } from "effect";
import { vi } from "vite-plus/test";

const createBitmap = globalThis.createImageBitmap;

export const holdDecoding = () => {
  const bitmaps = new globalThis.Map<string, Deferred.Deferred<ImageBitmap, DOMException>>();

  const bitmapOf = (fileName: string) => {
    const bitmap = bitmaps.get(fileName) ?? Deferred.makeUnsafe<ImageBitmap, DOMException>();
    bitmaps.set(fileName, bitmap);

    return bitmap;
  };

  vi.stubGlobal("createImageBitmap", (file: File) =>
    Effect.runPromise(Deferred.await(bitmapOf(file.name))),
  );

  return {
    finish: async (fileName: string) => {
      const bitmap = await createBitmap(new ImageData(1, 1));
      await Effect.runPromise(Deferred.succeed(bitmapOf(fileName), bitmap));
    },
    refuse: (fileName: string) =>
      Effect.runPromise(
        Deferred.fail(
          bitmapOf(fileName),
          new DOMException("The source image could not be decoded.", "InvalidStateError"),
        ),
      ),
  };
};
