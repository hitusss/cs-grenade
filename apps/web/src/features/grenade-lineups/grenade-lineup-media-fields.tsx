import type { GrenadeLineupForm } from "./use-grenade-lineup-form";

import { Array, Option } from "effect";

import { maxGrenadeLineupImages } from "@cs-grenade/contracts/grenade-lineups";

import { FieldDescription, FieldError, FieldLegend, FieldSet } from "@/components/ui/field";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ImagesPicker } from "@/features/media/images-picker";
import { MediaTab, MediaTabsList } from "@/features/media/media-tabs";
import { VideoPicker } from "@/features/media/video-picker";
import { invalidOf } from "@/lib/form";

export function GrenadeLineupMediaFields({
  form,
  onConvertingChange,
}: {
  form: GrenadeLineupForm;
  onConvertingChange: (converting: boolean) => void;
}) {
  return (
    <form.Field name="media">
      {(mediaField) => {
        const invalid = invalidOf(mediaField.state.meta);
        const { images, video } = mediaField.state.value;

        return (
          <FieldSet>
            <FieldLegend>Images and video</FieldLegend>
            <FieldDescription>
              Show where to stand and where to aim: up to {maxGrenadeLineupImages} images, in the
              order a player follows them, a video, or both.
            </FieldDescription>
            <Tabs
              defaultValue={
                Array.isReadonlyArrayEmpty(images) && Option.isSome(video) ? "video" : "images"
              }
            >
              <MediaTabsList aria-label="Add">
                <MediaTab value="images" count={images.length}>
                  Images
                </MediaTab>
                <MediaTab value="video" count={Option.isNone(video) ? 0 : 1}>
                  Video
                </MediaTab>
              </MediaTabsList>
              <TabsContent value="images" keepMounted className="pt-2">
                <form.Field name="media.images" mode="array">
                  {(field) => (
                    <>
                      <ImagesPicker
                        kind="grenadeLineupImage"
                        label="Image files"
                        maxImages={maxGrenadeLineupImages}
                        value={field.state.value}
                        invalid={invalid || invalidOf(field.state.meta)}
                        onConvertingChange={onConvertingChange}
                        onAdd={(image) => {
                          field.pushValue(image);
                          mediaField.handleBlur();
                        }}
                        onRemove={(index) => {
                          field.removeValue(index);
                          mediaField.handleBlur();
                        }}
                        onMove={({ from, to }) => field.moveValue(from, to)}
                      />
                      {invalidOf(field.state.meta) && (
                        <FieldError errors={field.state.meta.errors} />
                      )}
                    </>
                  )}
                </form.Field>
              </TabsContent>
              <TabsContent value="video" keepMounted className="pt-2">
                <form.Field name="media.video">
                  {(field) => (
                    <VideoPicker
                      label="Video file"
                      value={field.state.value}
                      invalid={invalid}
                      onConvertingChange={onConvertingChange}
                      onChange={(next) => {
                        field.handleChange(next);
                        mediaField.handleBlur();
                      }}
                    />
                  )}
                </form.Field>
              </TabsContent>
            </Tabs>
            {invalid && <FieldError errors={mediaField.state.meta.errors} />}
          </FieldSet>
        );
      }}
    </form.Field>
  );
}
