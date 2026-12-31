import { Context, Effect, Schema } from "effect";

interface ImageSize {
  readonly width: number;
  readonly height: number;
}

class ImageLoadFailed extends Schema.TaggedError<
  ImageLoadFailed,
  { readonly brand: unique symbol }
>()("ImageLoadFailed", { url: Schema.String, cause: Schema.Defect() }) {}

export const imagePriority = Context.Reference<"auto" | "low">(
  "@cs-grenade/web/features/media/imagePriority",
  {
    defaultValue: () => "auto",
  },
);

export const measureImage = Effect.fn("Media.measureImage")(function* (url: string) {
  const priority = yield* imagePriority;

  return yield* Effect.callback<ImageSize, ImageLoadFailed>((resume) => {
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = priority;
    image.onload = () =>
      resume(Effect.succeed({ width: image.naturalWidth, height: image.naturalHeight }));
    image.onerror = (cause) => resume(Effect.fail(new ImageLoadFailed({ url, cause })));
    image.src = url;

    return Effect.sync(() => image.removeAttribute("src"));
  });
});
