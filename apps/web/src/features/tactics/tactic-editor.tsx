import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { CurrentTactic, TacticFields } from "./tactic-form";

import { useQuery } from "@rocicorp/zero/react";
import { useSelector } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { Array, Effect, Equal, Option } from "effect";
import { useId, useMemo, useState } from "react";

import { can, queries } from "@cs-grenade/sync";

import { SubmitFailure } from "@/components/submit-failure";
import { useAccess } from "@/features/access/access-provider";
import { defaultFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { grenadeLineupLinks } from "@/features/grenade-lineups/mention-links";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { usePreloadGrenadeLineupMedia } from "@/features/grenade-lineups/use-preload-grenade-lineup-media";
import { viewedRadarOf } from "@/features/maps/viewed-radar";
import { isComplete } from "@/features/sync/is-complete";
import { mutationErrorMessage } from "@/features/sync/mutation-message";
import { QueryFailure } from "@/features/sync/query-failure";
import { useMutate } from "@/features/sync/use-mutate";
import { useSaveForm } from "@/features/sync/use-save-form";
import { conflictFailureOf, SubmitStatus } from "@/lib/submit-status";
import { availableTacticContentOf, deletedTacticContentOf } from "./available-tactic-content";
import { DeletedTacticContent } from "./deleted-tactic-content";
import { LinkedGrenadeLineups } from "./linked-grenade-lineups";
import { grenadeLineupMentionsOf, linkedGrenadeLineupsOf } from "./mentioned-grenade-lineups";
import { MissingTacticMap } from "./missing-tactic-map";
import { OpenedTactic } from "./opened-tactic";
import { saveTactic } from "./save-tactic";
import { newTarget, nextSaveOf, saveConflictOf, SaveTarget } from "./save-target";
import { TacticBoard } from "./tactic-board";
import { TacticDetails } from "./tactic-details";
import { editing, TacticEditing, viewing } from "./tactic-editing";
import { emptyTacticFields, tacticFieldsOf } from "./tactic-form";
import { TacticFormActions } from "./tactic-form-actions";
import { TacticFormFields } from "./tactic-form-fields";
import { tacticFormLabelsOf } from "./tactic-form-labels";
import { TacticViewActions } from "./tactic-view-actions";
import { useTacticForm } from "./use-tactic-form";

const noLandingSpots = Array.empty<never>();

export function TacticEditor({
  initial,
  opened,
}: {
  initial: TacticEditing;
  opened: OpenedTactic;
}) {
  const access = useAccess();
  const navigate = useNavigate();
  const openNewTactic = (tacticId: string) =>
    Effect.promise(() =>
      navigate({
        to: "/tactics/$tacticId",
        params: { tacticId },
        replace: true,
        ignoreBlocker: true,
      }),
    );
  const formId = useId();
  const [editState, setEditState] = useState(initial);
  const isEditing = TacticEditing.guards.Editing(editState);
  const { save, saveStatus, stopSaving } = useSaveForm(mutationErrorMessage);

  const form = useTacticForm({ onSubmit: (fields) => submit(fields) });
  const values = useSelector(form.store, (state) => state.values);
  const fields = isEditing ? Option.some(values) : Option.none();
  const target = isEditing ? editState.target : newTarget;
  const initialFields = isEditing ? editState.initial : emptyTacticFields;
  const isNew = SaveTarget.guards.New(target);
  const [mentionedIds, setMentionedIds] = useState<ReadonlyArray<string>>([]);
  const [guide, setGuide] = useState(Option.none<string>());
  const saving = SubmitStatus.guards.Submitting(saveStatus);
  const { mutateConfirmed } = useMutate();
  const [maps, mapDetails] = useQuery(queries.maps.list());

  const current = OpenedTactic.$is("Saved")(opened)
    ? Option.some(opened.tactic)
    : Option.none<CurrentTactic>();
  const deleted = OpenedTactic.$is("Deleted")(opened);
  const shownTactic = Option.orElse(fields, (): Option.Option<TacticFields> => current);
  const tacticMap = Option.flatMap(shownTactic, ({ mapId }) =>
    Array.findFirst(maps, (map) => Option.contains(mapId, map.id)),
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
  const deletedContent = Option.map(fields, (content) =>
    deletedTacticContentOf(content, availableIds),
  );
  const hasDeletedDrawings =
    Option.isSome(tacticMap) &&
    isComplete(mapDetails) &&
    Option.exists(deletedContent, ({ hasDrawings }) => hasDrawings);
  const hasDeletedGrenadeLineups =
    isComplete(landingSpotDetails) &&
    Option.exists(deletedContent, ({ hasGrenadeLineups }) => hasGrenadeLineups);
  const nextSave = nextSaveOf(target, {
    map: tacticMap,
    saving,
    hasConflict: Option.isSome(conflictFailure),
    savesAsNew,
    hasDeletedContent: hasDeletedDrawings || hasDeletedGrenadeLineups,
  });
  const canSave = Option.isSome(nextSave);

  const submit = (fields: TacticFields) => {
    if (Option.isNone(nextSave)) {
      return;
    }

    const { target: nextTarget } = nextSave.value;
    setEditState((previous) =>
      TacticEditing.guards.Editing(previous)
        ? editing(nextTarget, { initial: previous.initial })
        : previous,
    );

    save(
      saveTactic(fields, {
        nextSave: nextSave.value,
        mutate: mutateConfirmed,
        onCreated: openNewTactic,
      }),
      () => {
        if (SaveTarget.guards.Existing(nextTarget)) {
          setEditState(viewing);
        }
      },
    );
  };

  if (Option.isNone(shownTactic)) {
    return OpenedTactic.$match(opened, {
      New: () => null,
      Loading: ({ notice }) => notice,
      Saved: () => null,
      Deleted: ({ notice }) => notice,
    });
  }

  const tactic = shownTactic.value;
  const editorMentions = {
    links: grenadeLineupLinks,
    options: mentions,
    onChange: setMentionedIds,
    onOpen: openGuide,
  };

  const startEditing = (saved: CurrentTactic) => {
    const { id: tacticId, version: expectedVersion } = saved;
    const nextFields = tacticFieldsOf(saved, availableIds);

    form.reset(nextFields, { keepDefaultValues: true });
    setEditState(
      editing(SaveTarget.cases.Existing.make({ tacticId, expectedVersion }), {
        initial: nextFields,
      }),
    );
  };

  const hasMapContent =
    Option.exists(fields, ({ drawings }) => Array.isReadonlyArrayNonEmpty(drawings)) ||
    linkedIds.size > 0;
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
    stopSaving();
    if (isNew) {
      void navigate({ to: "/tactics", ignoreBlocker: true });
    } else {
      setEditState(viewing);
    }
  };

  const { title, submitLabel } = tacticFormLabelsOf({
    isNew,
    savesAsNew,
    name: initialFields.name,
  });

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div inert={saving} className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
          {Option.isSome(fields) ? (
            <TacticFormFields
              form={form}
              formId={formId}
              title={title}
              maps={maps}
              isNew={isNew}
              hasMapContent={hasMapContent}
              mentions={editorMentions}
              canSave={canSave}
            />
          ) : (
            <TacticDetails
              tactic={tactic}
              mapName={Option.map(tacticMap, ({ name }) => name)}
              createdById={Option.flatMap(current, ({ createdById }) => createdById)}
              mentions={editorMentions}
            />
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
          <MissingTacticMap
            isChosen={Option.isSome(tactic.mapId)}
            hasMaps={Array.isReadonlyArrayNonEmpty(maps)}
            mapDetails={mapDetails}
          />
        )}
      </div>
      <SubmitFailure status={shownStatus} />
      {Option.isSome(tacticMap) && <QueryFailure details={mapDetails} subject="this Map" />}
      <QueryFailure details={landingSpotDetails} subject="this Map's Grenade Lineups" />
      <footer className="flex flex-wrap justify-end gap-2 empty:hidden">
        {Option.isSome(fields) && (
          <TacticFormActions
            formId={formId}
            saveStatus={saveStatus}
            canSave={canSave}
            idleLabel={submitLabel}
            hasChanges={!Equal.equals(values, initialFields)}
            onCancel={cancel}
          />
        )}
        {!isEditing && OpenedTactic.$is("Saved")(opened) && (
          <TacticViewActions
            name={opened.tactic.name}
            createdById={opened.tactic.createdById}
            isLoaded={
              Option.isSome(tacticMap) && isComplete(mapDetails) && isComplete(landingSpotDetails)
            }
            onEdit={() => startEditing(opened.tactic)}
            onDelete={opened.onDelete}
          />
        )}
      </footer>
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
