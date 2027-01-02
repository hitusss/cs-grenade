import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { LandingSpot } from "@cs-grenade/sync";
import type { QueryResultDetails } from "@rocicorp/zero";
import type { GrenadeLineupFields } from "./grenade-lineup-form";
import type { RadarsUppermostFirst } from "@/features/maps/viewed-radar";
import type { Mutation } from "@/features/sync/mutation";

import { useForm, useSelector } from "@tanstack/react-form";
import { Array, Equal, Option, Schema } from "effect";
import { useId } from "react";

import {
  maxGrenadeLineupImages,
  mouseButtons,
  movements,
} from "@cs-grenade/contracts/grenade-lineups";

import { useDiscardChanges } from "@/components/discard-changes";
import { MarkdownEditor } from "@/components/markdown/markdown";
import { SaveDialogFooter } from "@/components/save-dialog-footer";
import { SegmentedControl } from "@/components/segmented-control";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { GrenadePicker } from "@/features/grenades/grenade-picker";
import { ImagesPicker } from "@/features/media/images-picker";
import { mediaSaveErrorMessage } from "@/features/media/media-save-error-message";
import { MediaTab, MediaTabsList } from "@/features/media/media-tabs";
import { usePendingConversions } from "@/features/media/use-pending-conversions";
import { VideoPicker } from "@/features/media/video-picker";
import { SidePicker } from "@/features/sides/side-picker";
import { isConfirmed } from "@/features/sync/is-confirmed";
import { QueryFailure } from "@/features/sync/query-failure";
import { useSaveForm } from "@/features/sync/use-save-form";
import { invalidOf } from "@/lib/form";
import { conflictFailureOf, SubmitStatus } from "@/lib/submit-status";
import {
  LandingSpotField,
  otherMovementErrorMessage,
  ValidGrenadeLineupFields,
} from "./grenade-lineup-form";
import { mouseButtonLabels, movementLabels } from "./labels";
import { PlacementPicker } from "./placement-picker";
import { saveGrenadeLineup } from "./save-grenade-lineup";

const validator = Schema.toStandardSchemaV1(Schema.toType(ValidGrenadeLineupFields));

export function GrenadeLineupFormDialog({
  title,
  description,
  submitLabel,
  initial,
  radars,
  landingSpots,
  requiredData,
  conflict,
  onClose,
  onSave,
}: {
  title: string;
  description: string;
  submitLabel: string;
  initial: GrenadeLineupFields;
  radars: RadarsUppermostFirst;
  landingSpots: ReadonlyArray<LandingSpot>;
  requiredData: ReadonlyArray<QueryResultDetails>;
  conflict: Option.Option<string>;
  onClose: () => void;
  onSave: (grenadeLineup: GrenadeLineupDraft) => Mutation;
}) {
  const id = useId();
  const { save, saveStatus } = useSaveForm(mediaSaveErrorMessage);
  const { pendingConversions, onConvertingChange } = usePendingConversions();
  const isConverting = pendingConversions > 0;
  const isLoaded = Array.every(requiredData, isConfirmed);
  const readyLabel = isLoaded ? submitLabel : "Loading the Map…";
  const idleLabel = isConverting ? "Converting media…" : readyLabel;
  const conflictFailure = conflictFailureOf({ saveStatus, conflict });
  const isSaving = SubmitStatus.guards.Submitting(saveStatus);
  const canSave = !isSaving && isLoaded && !isConverting && Option.isNone(conflictFailure);
  const form = useForm({
    defaultValues: initial,
    validators: { onChange: validator, onSubmit: validator },
    onSubmit: ({ value }) => save(saveGrenadeLineup(value, onSave), onClose),
  });
  const hasNewFields = useSelector(form.store, ({ values }) => !Equal.equals(values, initial));
  const { close, confirmation } = useDiscardChanges({
    hasChanges: hasNewFields || isConverting,
    isSaving,
    onDiscard: onClose,
  });
  const otherMovementInvalid = useSelector(form.store, ({ values }) => {
    const meta = form.getFieldMeta("otherMovement");

    return values.movement === "other" && meta !== undefined && invalidOf(meta);
  });

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="p-4 pr-12">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSave) {
              void form.handleSubmit();
            }
          }}
        >
          <div
            inert={isSaving}
            className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-4"
          >
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
              <FieldSet>
                <FieldLegend>Where</FieldLegend>
                <form.Field name="landingSpot">
                  {(landingSpotField) => (
                    <form.Field name="throwPosition">
                      {(throwField) => {
                        const invalid =
                          invalidOf(landingSpotField.state.meta) ||
                          invalidOf(throwField.state.meta);
                        const landingSpot = Option.getOrUndefined(landingSpotField.state.value);

                        return (
                          <>
                            <PlacementPicker
                              radars={radars}
                              landingSpots={landingSpots}
                              landingSpot={landingSpotField.state.value}
                              throwPosition={throwField.state.value}
                              invalid={invalid}
                              onLandingSpotChange={(next) => {
                                landingSpotField.handleChange(Option.some(next));
                                landingSpotField.handleBlur();
                              }}
                              onThrowPositionChange={(next) => {
                                throwField.handleChange(Option.some(next));
                                throwField.handleBlur();
                              }}
                            />
                            {landingSpot !== undefined &&
                              LandingSpotField.guards.New(landingSpot) && (
                                <Field data-invalid={invalidOf(landingSpotField.state.meta)}>
                                  <FieldLabel htmlFor={`${id}-landing-spot-name`}>
                                    Landing Spot name
                                  </FieldLabel>
                                  <Input
                                    id={`${id}-landing-spot-name`}
                                    placeholder="Window"
                                    autoComplete="off"
                                    value={landingSpot.name}
                                    aria-invalid={invalidOf(landingSpotField.state.meta)}
                                    onBlur={landingSpotField.handleBlur}
                                    onChange={(event) =>
                                      landingSpotField.handleChange(
                                        Option.some({
                                          ...landingSpot,
                                          name: event.target.value,
                                        }),
                                      )
                                    }
                                  />
                                </Field>
                              )}
                            {landingSpot !== undefined &&
                              LandingSpotField.guards.Existing(landingSpot) && (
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
                        <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
                        <Input
                          id={`${id}-name`}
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
                      <SidePicker value={field.state.value} onChange={field.handleChange} />
                    )}
                  </form.Field>
                  <form.Field name="grenade">
                    {(field) => (
                      <GrenadePicker value={field.state.value} onChange={field.handleChange} />
                    )}
                  </form.Field>
                </div>
                <form.Field name="mouseButton">
                  {(field) => (
                    <Field>
                      <FieldLabel>Mouse Button</FieldLabel>
                      <SegmentedControl
                        label="Mouse Button"
                        options={mouseButtons}
                        names={mouseButtonLabels}
                        value={field.state.value}
                        onChange={field.handleChange}
                        appearance="labels"
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="movement">
                  {(field) => (
                    <Field data-invalid={otherMovementInvalid}>
                      <FieldLabel>Movement</FieldLabel>
                      <SegmentedControl
                        label="Movement"
                        options={movements}
                        names={movementLabels}
                        value={field.state.value}
                        onChange={field.handleChange}
                        appearance="labels"
                      />
                      {field.state.value === "other" && (
                        <form.Field
                          name="otherMovement"
                          validators={{
                            onChange: ({ value }) => otherMovementErrorMessage(value),
                            onSubmit: ({ value }) => otherMovementErrorMessage(value),
                          }}
                        >
                          {(otherField) => {
                            const invalid = invalidOf(otherField.state.meta);

                            return (
                              <>
                                <Input
                                  aria-label="Describe the Movement"
                                  placeholder="Such as crouch-jumping"
                                  autoComplete="off"
                                  autoFocus
                                  value={otherField.state.value}
                                  aria-invalid={invalid}
                                  onBlur={otherField.handleBlur}
                                  onChange={(event) => otherField.handleChange(event.target.value)}
                                />
                                {invalid && (
                                  <FieldError
                                    errors={Array.map(otherField.state.meta.errors, (error) =>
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
                        id={`${id}-jump-throw`}
                        checked={field.state.value}
                        onCheckedChange={(checked) => field.handleChange(checked)}
                      />
                      <FieldLabel htmlFor={`${id}-jump-throw`}>Jump Throw</FieldLabel>
                    </Field>
                  )}
                </form.Field>
                <form.Field name="airTime">
                  {(field) => {
                    const invalid = invalidOf(field.state.meta);

                    return (
                      <Field data-invalid={invalid}>
                        <FieldLabel htmlFor={`${id}-air-time`}>
                          Air Time in seconds (optional)
                        </FieldLabel>
                        <Input
                          id={`${id}-air-time`}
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
                      Show where to stand and where to aim: up to {maxGrenadeLineupImages} images,
                      in the order a player follows them, a video, or both.
                    </FieldDescription>
                    <Tabs
                      defaultValue={
                        Array.isReadonlyArrayEmpty(images) && Option.isSome(video)
                          ? "video"
                          : "images"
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
            <form.Field name="description">
              {(field) => {
                const invalid = invalidOf(field.state.meta);

                return (
                  <Field data-invalid={invalid}>
                    <FieldLabel htmlFor={`${id}-description`}>Description (optional)</FieldLabel>
                    <MarkdownEditor
                      id={`${id}-description`}
                      label="Description"
                      defaultValue={field.state.value}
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
          </div>
          <div className="flex flex-col gap-3 border-t p-4">
            {Array.map(requiredData, (details, index) => (
              <QueryFailure
                key={index}
                details={details}
                subject="this Map's Radars and Landing Spots"
              />
            ))}
            <SaveDialogFooter
              saveStatus={Option.getOrElse(conflictFailure, () => saveStatus)}
              onClose={close}
              canSave={canSave}
              idleLabel={idleLabel}
            />
          </div>
        </form>
        {confirmation}
      </DialogContent>
    </Dialog>
  );
}
