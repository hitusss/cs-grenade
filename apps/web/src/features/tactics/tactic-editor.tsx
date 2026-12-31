import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { ReactNode } from "react";

import { useQuery } from "@rocicorp/zero/react";
import { useForm, useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { Array, Effect, Equal, Option, Schema } from "effect";
import { MapIcon, PencilIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";

import { can, canChangeContent, queries } from "@cs-grenade/sync";

import { ConfirmButton } from "@/components/confirmation";
import { ContentState } from "@/components/content-state";
import { MarkdownEditor, MarkdownView } from "@/components/markdown/markdown";
import { SubmitFailure } from "@/components/submit-failure";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAccess } from "@/features/access/access-provider";
import { defaultFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { grenadeLineupLinks } from "@/features/grenade-lineups/mention-links";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { usePreloadGrenadeLineupMedia } from "@/features/grenade-lineups/use-preload-grenade-lineup-media";
import { mapChoicesOf } from "@/features/maps/map-choices";
import { MapPicker } from "@/features/maps/map-picker";
import { noMapsHintOf } from "@/features/maps/no-maps-hint";
import { viewedRadarOf } from "@/features/maps/viewed-radar";
import { AddedBy } from "@/features/members/added-by";
import { sideNames } from "@/features/sides/labels";
import { SidePicker } from "@/features/sides/side-picker";
import { EmptyResult } from "@/features/sync/empty-result";
import { isComplete } from "@/features/sync/is-complete";
import { QueryFailure } from "@/features/sync/query-failure";
import { useMutate } from "@/features/sync/use-mutate";
import { useLifetime } from "@/hooks/use-lifetime";
import { invalidOf } from "@/lib/form";
import { conflictFailureOf, SubmitStatus, submitIdle, submitting } from "@/lib/submit-status";
import { availableTacticContentOf } from "./available-tactic-content";
import { DeletedTacticContent } from "./deleted-tactic-content";
import { LinkedGrenadeLineups } from "./linked-grenade-lineups";
import { grenadeLineupMentionsOf, linkedGrenadeLineupsOf } from "./mentioned-grenade-lineups";
import { submitTactic, TacticSaveResult } from "./save-tactic";
import { newTarget, nextSaveOf, saveConflictOf, SaveTarget } from "./save-target";
import { TacticBoard } from "./tactic-board";
import { editing, type EditingTactic, TacticEditing, viewing } from "./tactic-editing";
import {
  type CurrentTactic,
  emptyTacticFields,
  type TacticFields,
  tacticFieldsOf,
  ValidTacticFields,
} from "./tactic-form";
import { TacticFormActions } from "./tactic-form-actions";
import { tacticFormLabelsOf } from "./tactic-form-labels";

const validator = Schema.toStandardSchemaV1(Schema.toType(ValidTacticFields));

const noLandingSpots = Array.empty<never>();

export function TacticEditor({
  initial,
  current,
  deleted = false,
  unavailable = null,
  onDelete,
}: {
  initial: TacticEditing;
  current: Option.Option<CurrentTactic>;
  deleted?: boolean;
  unavailable?: ReactNode;
  onDelete?: (name: string) => void;
}) {
  const access = useAccess();
  const navigate = useNavigate();
  const back = () => void navigate({ to: "/tactics", ignoreBlocker: true });
  const id = useId();
  const formId = `${id}-form`;
  const nameId = `${id}-name`;
  const descriptionId = `${id}-description`;
  const [editState, setEditState] = useState(initial);
  const isEditing = TacticEditing.guards.Editing(editState);
  const lifetime = useLifetime(isEditing);

  const form = useForm({
    defaultValues: emptyTacticFields,
    validators: { onChange: validator, onSubmit: validator },
    onSubmit: ({ value }) => save(value),
  });
  const values = useStore(form.store, (state) => state.values);
  const fields = isEditing ? Option.some(values) : Option.none();
  const saveStatus = isEditing ? editState.saveStatus : submitIdle;
  const target = isEditing ? editState.target : newTarget;
  const initialFields = isEditing ? editState.initial : emptyTacticFields;
  const isNew = SaveTarget.guards.New(target);
  const updateEditing = (update: (state: EditingTactic) => TacticEditing) =>
    setEditState((previous) =>
      TacticEditing.guards.Editing(previous) ? update(previous) : previous,
    );
  const setSaveStatus = (next: SubmitStatus) =>
    updateEditing((state) => ({ ...state, saveStatus: next }));
  const [mentionedIds, setMentionedIds] = useState<ReadonlyArray<string>>([]);
  const [guide, setGuide] = useState(Option.none<string>());
  const saving = SubmitStatus.guards.Submitting(saveStatus);
  const { mutateConfirmed } = useMutate();
  const [maps, mapDetails] = useQuery(queries.maps.list());

  const shownTactic = Option.orElse(fields, (): Option.Option<TacticFields> => current);
  const tacticMap = Option.flatMap(shownTactic, ({ mapId }) =>
    Array.findFirst(maps, (map) => map.id === mapId),
  );
  const canSaveAsNew = can(access, "tactic.create") && Option.isSome(tacticMap);
  const conflict = saveConflictOf(target, { current, deleted, canSaveAsNew });
  const conflictFailure = conflictFailureOf({ saveStatus, conflict });
  const savesAsNew = Option.isSome(conflictFailure) && deleted && canSaveAsNew;
  const shownStatus = Option.getOrElse(conflictFailure, () => saveStatus);
  const [queriedLandingSpots, landingSpotDetails] = useQuery(
    Option.isSome(tacticMap) &&
      queries.grenadeLineups.landingSpotsOfMap({ mapId: tacticMap.value.id }),
  );

  const landingSpots = queriedLandingSpots ?? noLandingSpots;
  const mentions = useMemo(() => grenadeLineupMentionsOf(landingSpots), [landingSpots]);
  const radars = Array.map(Option.isSome(tacticMap) ? tacticMap.value.radars : [], viewedRadarOf);

  const closeGuide = () => setGuide(Option.none());
  const openGuide = (grenadeLineupId: string) => setGuide(Option.some(grenadeLineupId));
  const editor = useGrenadeLineupEditor({
    radars,
    landingSpots,
    requiredData: [landingSpotDetails],
    filter: defaultFilter,
  });

  const { description, grenadeLineupIds: addedIds } = Option.getOrElse(
    shownTactic,
    () => emptyTacticFields,
  );
  const { linkedIds, shown } = useMemo(
    () =>
      linkedGrenadeLineupsOf(landingSpots, {
        mentionedIds: description === "" ? [] : mentionedIds,
        addedIds,
      }),
    [landingSpots, description, mentionedIds, addedIds],
  );
  const shownGrenadeLineups = useMemo(
    () => Array.flatMap(shown, ({ grenadeLineups }) => grenadeLineups),
    [shown],
  );
  usePreloadGrenadeLineupMedia(
    Option.isSome(fields) ? Option.none() : Option.some(shownGrenadeLineups),
  );

  const availableIds = {
    radarIds: Array.map(radars, (radar) => radar.id),
    grenadeLineupIds: Array.map(mentions, ({ id }) => id),
  };
  const hasDeletedDrawings =
    Option.isSome(tacticMap) &&
    isComplete(mapDetails) &&
    Option.exists(
      fields,
      (content) =>
        availableTacticContentOf(content, availableIds).drawings.length < content.drawings.length,
    );
  const hasDeletedGrenadeLineups =
    isComplete(landingSpotDetails) &&
    Option.exists(
      fields,
      (content) =>
        availableTacticContentOf(content, availableIds).grenadeLineupIds.length <
        content.grenadeLineupIds.length,
    );
  const nextSave = nextSaveOf(target, {
    map: tacticMap,
    saving,
    hasConflict: Option.isSome(conflictFailure),
    savesAsNew,
    hasDeletedContent: hasDeletedDrawings || hasDeletedGrenadeLineups,
  });
  const canSave = Option.isSome(nextSave);

  if (Option.isNone(shownTactic)) {
    return unavailable;
  }

  const tactic = shownTactic.value;
  const editorMentions = {
    links: grenadeLineupLinks,
    options: mentions,
    onChange: setMentionedIds,
    onOpen: openGuide,
  };

  function save(fields: TacticFields) {
    const signal = lifetime.current;
    if (!signal || Option.isNone(nextSave)) {
      return;
    }

    const { mapId, target: nextTarget } = nextSave.value;
    updateEditing((state) => ({ ...state, target: nextTarget, saveStatus: submitting }));
    const showResult = TacticSaveResult.match({
      Failed: setSaveStatus,
      Saved: ({ tacticId }) => {
        if (SaveTarget.guards.Existing(nextTarget)) {
          setEditState(viewing);
        } else {
          void navigate({
            to: "/tactics/$tacticId",
            params: { tacticId },
            replace: true,
            ignoreBlocker: true,
          });
        }
      },
    });

    Effect.runFork(
      submitTactic({ ...fields, mapId }, { target: nextTarget, submit: mutateConfirmed }).pipe(
        Effect.map(showResult),
      ),
      { signal },
    );
  }

  function startEditing() {
    if (Option.isNone(current)) {
      return;
    }

    const { id: tacticId, version: expectedVersion } = current.value;
    const nextFields = tacticFieldsOf(current.value, availableIds);

    form.reset(nextFields, { keepDefaultValues: true });
    setEditState(
      editing(SaveTarget.cases.Existing.make({ tacticId, expectedVersion }), {
        initial: nextFields,
      }),
    );
  }

  const hasMapContent =
    Option.exists(fields, ({ drawings }) => Array.isReadonlyArrayNonEmpty(drawings)) ||
    linkedIds.size > 0;
  const noMaps = Array.isReadonlyArrayEmpty(maps);
  const mapPrompt = noMaps
    ? noMapsHintOf(access, { adding: "a Tactic" })
    : "Choose a Map to see its Radar.";
  const noMapTitle = tactic.mapId
    ? "Map not found. Return to Tactics and choose another Tactic."
    : mapPrompt;
  const missingMap =
    noMaps || tactic.mapId ? (
      <EmptyResult details={mapDetails} loadingLabel="Loading Map…" subject="the Map">
        <ContentState icon={MapIcon} title={noMapTitle} />
      </EmptyResult>
    ) : (
      <ContentState icon={MapIcon} title={noMapTitle} />
    );
  const boardMode = Option.isSome(fields) ? "edit" : "view";
  const updateDrawings = Option.isSome(fields)
    ? (drawings: Drawings) => form.setFieldValue("drawings", drawings)
    : undefined;
  const link = (grenadeLineupId: string) =>
    form.setFieldValue("grenadeLineupIds", (previous) => [...previous, grenadeLineupId]);
  const unlink = (grenadeLineupId: string) =>
    form.setFieldValue("grenadeLineupIds", (previous) =>
      Array.filter(previous, (id) => id !== grenadeLineupId),
    );
  const removeDeletedDrawings = () =>
    form.setFieldValue(
      "drawings",
      availableTacticContentOf(form.state.values, availableIds).drawings,
    );
  const removeDeletedGrenadeLineups = () =>
    form.setFieldValue(
      "grenadeLineupIds",
      availableTacticContentOf(form.state.values, availableIds).grenadeLineupIds,
    );
  const cancel = () => {
    if (isNew) {
      back();
    } else {
      setEditState(viewing);
    }
  };

  const { title, submitLabel } = tacticFormLabelsOf({
    isNew,
    savesAsNew,
    name: initialFields.name,
  });
  const createdById = Option.match(current, {
    onNone: () => null,
    onSome: (saved) => saved.createdById,
  });
  const canEdit = canChangeContent(access, { content: "tactic", action: "update", createdById });
  const canDelete = canChangeContent(access, { content: "tactic", action: "delete", createdById });

  const actions = (
    <footer className="flex flex-wrap justify-end gap-2 empty:hidden">
      {Option.isSome(fields) ? (
        <TacticFormActions
          formId={formId}
          saveStatus={saveStatus}
          canSave={canSave}
          idleLabel={submitLabel}
          hasChanges={!Equal.equals(values, initialFields)}
          onCancel={cancel}
        />
      ) : (
        <>
          {canEdit && (
            <Button
              variant="outline"
              disabled={
                Option.isNone(tacticMap) ||
                !isComplete(mapDetails) ||
                !isComplete(landingSpotDetails)
              }
              onClick={startEditing}
            >
              <PencilIcon />
              Edit Tactic
            </Button>
          )}
          {canDelete && (
            <ConfirmButton
              title={`Delete ${tactic.name}?`}
              description="Its drawings are deleted with it. Its Grenade Lineups stay. This can’t be undone."
              action="Delete Tactic"
              onConfirm={() => onDelete?.(tactic.name)}
            >
              Delete Tactic
            </ConfirmButton>
          )}
        </>
      )}
    </footer>
  );

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div inert={saving} className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
          {Option.isSome(fields) ? (
            <form
              id={formId}
              noValidate
              className="flex min-w-0 flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (canSave) {
                  void form.handleSubmit();
                }
              }}
            >
              <h1 className="text-2xl font-bold wrap-anywhere">{title}</h1>
              <form.Field name="name">
                {(field) => {
                  const invalid = invalidOf(field.state.meta);
                  return (
                    <Field data-invalid={invalid}>
                      <FieldLabel htmlFor={nameId} className="text-sm font-semibold">
                        Name
                      </FieldLabel>
                      <Input
                        id={nameId}
                        placeholder="B execute"
                        autoComplete="off"
                        className="h-10"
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
              <div className="flex flex-wrap items-end gap-3">
                <form.Field name="mapId">
                  {(field) => (
                    <MapPicker
                      maps={mapChoicesOf(maps)}
                      value={field.state.value}
                      disabled={!isNew || hasMapContent}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="side">
                  {(field) => (
                    <SidePicker value={field.state.value} onChange={field.handleChange} />
                  )}
                </form.Field>
              </div>
              {isNew && hasMapContent && (
                <FieldDescription>
                  Remove drawings and linked Grenade Lineups to change the Map.
                </FieldDescription>
              )}
              <form.Field name="description">
                {(field) => {
                  const invalid = invalidOf(field.state.meta);
                  return (
                    <Field data-invalid={invalid}>
                      <FieldLabel htmlFor={descriptionId} className="text-sm font-semibold">
                        Description (optional)
                      </FieldLabel>
                      <MarkdownEditor
                        id={descriptionId}
                        className="[&_[contenteditable]]:min-h-96"
                        label="Description"
                        defaultValue={field.state.value}
                        placeholder="Describe the round…"
                        mentions={editorMentions}
                        invalid={invalid}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                      <FieldDescription>
                        Type @ to mention a Grenade Lineup by name and show it on the Radar.
                      </FieldDescription>
                      {invalid && <FieldError errors={field.state.meta.errors} />}
                    </Field>
                  );
                }}
              </form.Field>
            </form>
          ) : (
            <>
              <h1 className="text-2xl font-bold wrap-anywhere">{tactic.name}</h1>
              <p className="text-sm font-semibold">
                {Option.isSome(tacticMap) && `${tacticMap.value.name} · `}
                {sideNames[tactic.side]}
              </p>
              {createdById !== null && <AddedBy memberId={createdById} />}
              {tactic.description !== "" && (
                <MarkdownView markdown={tactic.description} mentions={editorMentions} />
              )}
            </>
          )}
          {Option.isSome(tacticMap) && (
            <LinkedGrenadeLineups
              mentions={mentions}
              linkedIds={linkedIds}
              addedIds={Option.map(fields, ({ grenadeLineupIds }) => grenadeLineupIds)}
              onAdd={link}
              onRemove={unlink}
              onOpen={openGuide}
            />
          )}
          <DeletedTacticContent
            hasDeletedGrenadeLineups={hasDeletedGrenadeLineups}
            hasDeletedDrawings={hasDeletedDrawings}
            onRemoveGrenadeLineups={removeDeletedGrenadeLineups}
            onRemoveDrawings={removeDeletedDrawings}
          />
        </div>
        {Option.isSome(tacticMap) ? (
          <TacticBoard
            key={`${tacticMap.value.id}:${boardMode}`}
            radars={radars}
            landingSpots={shown}
            drawings={tactic.drawings}
            onOpen={openGuide}
            onChange={updateDrawings}
          />
        ) : (
          missingMap
        )}
      </div>
      <SubmitFailure status={shownStatus} />
      <QueryFailure details={landingSpotDetails} subject="this Map’s Grenade Lineups" />
      {actions}
      {Option.isSome(guide) &&
        (editor.isOpen ? (
          editor.dialog
        ) : (
          <GrenadeLineupGuide
            grenadeLineupId={guide.value}
            onClose={closeGuide}
            onEdit={editor.edit}
            onDeleted={() => unlink(guide.value)}
          />
        ))}
    </section>
  );
}
