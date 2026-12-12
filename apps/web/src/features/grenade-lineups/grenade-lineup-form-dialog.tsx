import type { LandingSpot } from "@cs-grenade/sync";
import type { ViewedRadar } from "@/features/maps/map-view";

import { useForm, useStore } from "@tanstack/react-form";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useCallback, useState } from "react";

import {
  grenades,
  type GrenadeLineupDraft,
  maxGrenadeLineupImages,
  maxOtherMovementLength,
  mouseButtons,
  movements,
  sides,
} from "@cs-grenade/contracts/grenade-lineups";

import { MarkdownEditor } from "@/components/markdown/markdown";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ImagesPicker } from "@/features/media/images-picker";
import { uploadErrorMessage } from "@/features/media/upload-media";
import { VideoPicker } from "@/features/media/video-picker";
import { runtime } from "@/lib/api";
import { GrenadeIcon, SideIcon } from "./grenade-icon";
import { SegmentedChoice, sideNames } from "./grenade-lineup-filter";
import {
  describeOtherMovement,
  GrenadeLineupFields,
  uploadGrenadeLineupMedia,
} from "./grenade-lineup-form";
import { grenadeLabels, mouseButtonLabels, movementLabels } from "./labels";
import { MediaTab, MediaTabsList } from "./media-tabs";
import { PlacementPicker } from "./placement-picker";

const validator = Schema.toStandardSchemaV1(GrenadeLineupFields);

/**
 * Adds or edits a Grenade Lineup. Images and the video are converted when picked and
 * uploaded on save; `onSave` then stores it and resolves to an error message if it
 * couldn't. It should wait for the server, which alone checks the uploads, so a
 * refusal shows here with the form still filled in.
 */
export function GrenadeLineupFormDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  initial,
  radars,
  landingSpots,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submitLabel: string;
  initial: GrenadeLineupFields;
  radars: ReadonlyArray<ViewedRadar>;
  landingSpots: ReadonlyArray<LandingSpot>;
  onSave: (grenadeLineup: GrenadeLineupDraft) => Promise<string | undefined>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so each opening starts from `initial`. */}
        {open && (
          <GrenadeLineupForm
            initial={initial}
            radars={radars}
            landingSpots={landingSpots}
            submitLabel={submitLabel}
            onCancel={() => onOpenChange(false)}
            onSave={onSave}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const invalidOf = (meta: { isTouched: boolean; isValid: boolean }) =>
  meta.isTouched && !meta.isValid;

function GrenadeLineupForm({
  initial,
  radars,
  landingSpots,
  submitLabel,
  onCancel,
  onSave,
}: {
  initial: GrenadeLineupFields;
  radars: ReadonlyArray<ViewedRadar>;
  landingSpots: ReadonlyArray<LandingSpot>;
  submitLabel: string;
  onCancel: () => void;
  onSave: (grenadeLineup: GrenadeLineupDraft) => Promise<string | undefined>;
}) {
  const [saveError, setSaveError] = useState<string>();
  // Media still converting. Until they finish, the fields hold what they replace.
  const [converting, setConverting] = useState(0);
  const onConvertingChange = useCallback(
    (started: boolean) => setConverting((count) => count + (started ? 1 : -1)),
    [],
  );
  const form = useForm({
    defaultValues: initial,
    validators: { onChange: validator, onSubmit: validator },
    onSubmit: async ({ value }) => {
      setSaveError(undefined);
      const exit = await runtime.runPromiseExit(uploadGrenadeLineupMedia(value));
      if (Exit.isFailure(exit)) {
        const error = Cause.findErrorOption(exit.cause);
        return setSaveError(
          Option.isSome(error)
            ? uploadErrorMessage(error.value)
            : "Could not upload the files. Try again.",
        );
      }
      setSaveError(await onSave(exit.value));
    },
  });
  const grenade = useStore(form.store, (state) => state.values.grenade);

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (converting === 0) void form.handleSubmit();
      }}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <FieldSet>
          <FieldLegend>Where</FieldLegend>
          <form.Field name="landingSpot">
            {(landingSpotField) => (
              <form.Field name="throwPosition">
                {(throwField) => {
                  const invalid =
                    invalidOf(landingSpotField.state.meta) || invalidOf(throwField.state.meta);
                  const landingSpot = landingSpotField.state.value;
                  return (
                    <>
                      <PlacementPicker
                        radars={radars}
                        landingSpots={landingSpots}
                        grenade={grenade}
                        landingSpot={landingSpot}
                        throwPosition={throwField.state.value}
                        invalid={invalid}
                        onLandingSpotChange={(next) => {
                          landingSpotField.handleChange(next);
                          landingSpotField.handleBlur();
                        }}
                        onThrowPositionChange={(next) => {
                          throwField.handleChange(next);
                          throwField.handleBlur();
                        }}
                      />
                      {landingSpot?._tag === "New" && (
                        <Field data-invalid={invalidOf(landingSpotField.state.meta)}>
                          <FieldLabel htmlFor="landing-spot-name">Landing Spot name</FieldLabel>
                          <Input
                            id="landing-spot-name"
                            placeholder="Window"
                            autoComplete="off"
                            value={landingSpot.name}
                            aria-invalid={invalidOf(landingSpotField.state.meta)}
                            onBlur={landingSpotField.handleBlur}
                            onChange={(event) =>
                              landingSpotField.handleChange({
                                ...landingSpot,
                                name: event.target.value,
                              })
                            }
                          />
                        </Field>
                      )}
                      {landingSpot?._tag === "Existing" && (
                        <FieldDescription>Lands on {landingSpot.name}.</FieldDescription>
                      )}
                      {invalidOf(landingSpotField.state.meta) && (
                        <FieldError errors={landingSpotField.state.meta.errors} />
                      )}
                      {invalidOf(throwField.state.meta) && (
                        <FieldError errors={throwField.state.meta.errors} />
                      )}
                    </>
                  );
                }}
              </form.Field>
            )}
          </form.Field>
        </FieldSet>
        <FieldGroup>
          <form.Field name="name">
            {(field) => {
              const invalid = invalidOf(field.state.meta);
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor="grenade-lineup-name">Name</FieldLabel>
                  <Input
                    id="grenade-lineup-name"
                    placeholder="Window from T spawn"
                    autoComplete="off"
                    value={field.state.value}
                    aria-invalid={invalid}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  {invalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>
          <div className="flex flex-wrap gap-6">
            <form.Field name="side">
              {(field) => (
                <Field className="w-auto">
                  <FieldLabel>Side</FieldLabel>
                  <SegmentedChoice
                    label="Side"
                    options={sides}
                    names={sideNames}
                    value={field.state.value}
                    onChange={field.handleChange}
                    render={(side) => <SideIcon side={side} className="size-7" />}
                  />
                </Field>
              )}
            </form.Field>
            <form.Field name="grenade">
              {(field) => (
                <Field className="w-auto">
                  <FieldLabel>Grenade</FieldLabel>
                  <SegmentedChoice
                    label="Grenade"
                    options={grenades}
                    names={grenadeLabels}
                    value={field.state.value}
                    onChange={field.handleChange}
                    render={(option) => <GrenadeIcon grenade={option} className="size-6" />}
                  />
                </Field>
              )}
            </form.Field>
          </div>
          <form.Field name="mouseButton">
            {(field) => (
              <Field>
                <FieldLabel>Mouse button</FieldLabel>
                <SegmentedChoice
                  label="Mouse button"
                  options={mouseButtons}
                  names={mouseButtonLabels}
                  value={field.state.value}
                  onChange={field.handleChange}
                  itemClassName="h-8 px-3"
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="movement">
            {(field) => (
              <Field>
                <FieldLabel>Movement</FieldLabel>
                <SegmentedChoice
                  label="Movement"
                  options={movements}
                  names={movementLabels}
                  value={field.state.value}
                  onChange={field.handleChange}
                  itemClassName="h-8 px-3"
                />
                {field.state.value === "other" && (
                  <form.Field
                    name="otherMovement"
                    validators={{
                      onChange: ({ value }) => describeOtherMovement(value),
                      onSubmit: ({ value }) => describeOtherMovement(value),
                    }}
                  >
                    {(otherField) => {
                      const invalid = invalidOf(otherField.state.meta);
                      return (
                        <>
                          <Input
                            aria-label="Describe the movement"
                            placeholder="Such as crouch-jumping"
                            autoComplete="off"
                            autoFocus
                            maxLength={maxOtherMovementLength}
                            value={otherField.state.value}
                            aria-invalid={invalid}
                            onBlur={otherField.handleBlur}
                            onChange={(event) => otherField.handleChange(event.target.value)}
                          />
                          {invalid && (
                            <FieldError
                              errors={otherField.state.meta.errors.map((error) =>
                                typeof error === "string" ? { message: error } : error,
                              )}
                            />
                          )}
                        </>
                      );
                    }}
                  </form.Field>
                )}
              </Field>
            )}
          </form.Field>
          <form.Field name="jumpThrow">
            {(field) => (
              <Field orientation="horizontal" className="w-auto">
                <Switch
                  id="grenade-lineup-jump-throw"
                  checked={field.state.value}
                  onCheckedChange={(checked) => field.handleChange(checked)}
                />
                <FieldLabel htmlFor="grenade-lineup-jump-throw">Jump throw</FieldLabel>
              </Field>
            )}
          </form.Field>
          <form.Field name="airTime">
            {(field) => {
              const invalid = invalidOf(field.state.meta);
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor="grenade-lineup-air-time">
                    Air time in seconds (optional)
                  </FieldLabel>
                  <Input
                    id="grenade-lineup-air-time"
                    inputMode="decimal"
                    placeholder="1.5"
                    autoComplete="off"
                    value={field.state.value}
                    aria-invalid={invalid}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  {invalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>
        </FieldGroup>
      </div>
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
              <Tabs defaultValue={images.length === 0 && video !== null ? "video" : "images"}>
                <MediaTabsList aria-label="Add">
                  <MediaTab value="images" count={images.length}>
                    Images
                  </MediaTab>
                  <MediaTab value="video" count={video === null ? 0 : 1}>
                    Video
                  </MediaTab>
                </MediaTabsList>
                {/* Kept mounted, so a conversion carries on while the other tab is shown. */}
                <TabsContent value="images" keepMounted className="pt-2">
                  <form.Field name="media.images" mode="array">
                    {(field) => (
                      <>
                        <ImagesPicker
                          kind="grenadeLineupImage"
                          label="Image files"
                          max={maxGrenadeLineupImages}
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
                          onMove={(from, to) => field.moveValue(from, to)}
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
      <form.Field name="description">
        {(field) => {
          const invalid = invalidOf(field.state.meta);
          return (
            <Field data-invalid={invalid}>
              <FieldLabel htmlFor="grenade-lineup-description">Description (optional)</FieldLabel>
              <MarkdownEditor
                id="grenade-lineup-description"
                label="Description"
                initial={field.state.value}
                placeholder="Tips, timing, and what the Grenade Lineup is for."
                invalid={invalid}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
              />
              {invalid && <FieldError errors={field.state.meta.errors} />}
            </Field>
          );
        }}
      </form.Field>
      {saveError !== undefined && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {saveError}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <Button type="submit" disabled={isSubmitting || converting > 0}>
              {isSubmitting ? "Saving…" : converting > 0 ? "Converting media…" : submitLabel}
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  );
}
