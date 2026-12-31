import type { ImageKind } from "./image-formats";

import { Array, Effect, Option, Schema } from "effect";

import { convertToWebp, ImageConversionError } from "./convert-to-webp";
import { imageConversionMessage } from "./image-conversion-message";
import { MediaChoice, picked } from "./media-choice";

export const ImageSelectionError = Schema.TaggedUnion({
  ImageLimitExceeded: { maxImages: Schema.Finite, skipped: Schema.Finite },
  ConversionInterrupted: { fileName: Schema.String },
  ConversionFailed: { fileName: Schema.String, error: ImageConversionError },
});
export type ImageSelectionError = typeof ImageSelectionError.Type;

export const SelectedImage = Schema.TaggedUnion({
  Added: { image: MediaChoice },
  Refused: { error: ImageSelectionError },
});
export type SelectedImage = typeof SelectedImage.Type;

export const limitErrorOf = ({
  selected,
  room,
  maxImages,
}: {
  readonly selected: number;
  readonly room: number;
  readonly maxImages: number;
}): Option.Option<ImageSelectionError> =>
  selected > room
    ? Option.some(
        ImageSelectionError.cases.ImageLimitExceeded.make({ maxImages, skipped: selected - room }),
      )
    : Option.none();

export const conversionErrorsOf = (errors: ReadonlyArray<ImageSelectionError>) =>
  Array.filter(errors, (error) => !ImageSelectionError.guards.ImageLimitExceeded(error));

const refused = (error: ImageSelectionError) =>
  Effect.succeed(SelectedImage.cases.Refused.make({ error }));

const convertSelected = (file: File, kind: ImageKind): Effect.Effect<SelectedImage> =>
  convertToWebp(file, kind).pipe(
    Effect.map((bytes) => SelectedImage.cases.Added.make({ image: picked(bytes) })),
    Effect.catch((error) =>
      refused(ImageSelectionError.cases.ConversionFailed.make({ fileName: file.name, error })),
    ),
    Effect.catchDefect(() =>
      refused(ImageSelectionError.cases.ConversionInterrupted.make({ fileName: file.name })),
    ),
  );

export const convertInOrder = (
  files: ReadonlyArray<File>,
  {
    kind,
    onConverted,
  }: { readonly kind: ImageKind; readonly onConverted: (selected: SelectedImage) => void },
) =>
  Effect.forEach(
    files,
    (file) =>
      Effect.tap(convertSelected(file, kind), (selected) =>
        Effect.sync(() => onConverted(selected)),
      ),
    { discard: true },
  );

export const selectionErrorMessage = (error: ImageSelectionError) =>
  ImageSelectionError.match(error, {
    ConversionFailed: ({ fileName, error }) =>
      `Could not add ${fileName}. ${imageConversionMessage(error)}`,
    ImageLimitExceeded: ({ maxImages, skipped }) =>
      `Could not add all images because the limit is ${maxImages}. Files skipped: ${skipped}. Remove an image and select a skipped file again.`,
    ConversionInterrupted: ({ fileName }) =>
      `Could not add ${fileName} because its conversion stopped unexpectedly. Try another file.`,
  });
