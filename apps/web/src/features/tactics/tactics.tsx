import type { Drawings } from "@cs-grenade/contracts/drawing";

import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { Array, Effect, Exit, Option, Schema, pipe } from "effect";
import { CrosshairIcon, MapIcon, PencilIcon, TrashIcon, WaypointsIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";

import {
  maxTacticDescriptionLength,
  maxTacticGrenadeLineups,
  maxTacticNameLength,
} from "@cs-grenade/contracts/tactics";
import { can, mutators, queries, versionOf } from "@cs-grenade/sync";

import { ContentState, LoadFailure, LoadingState } from "@/components/content-state";
import { MarkdownEditor, MarkdownView } from "@/components/markdown/markdown";
import { SubmitFailure } from "@/components/submit-failure";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAccess } from "@/features/access/access-provider";
import { defaultFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { GrenadeLineupPicker } from "@/features/grenade-lineups/grenade-lineup-picker";
import { grenadeLineupLinks } from "@/features/grenade-lineups/mention";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { grenadeLabels } from "@/features/grenades/labels";
import { mapChoices } from "@/features/maps/map-choices";
import { MapPicker } from "@/features/maps/map-picker";
import { viewedRadarOf } from "@/features/maps/viewed-radar";
import { usePreloadGrenadeLineupMedia } from "@/features/preloading/use-preload-grenade-lineup-media";
import { RestrictedPage } from "@/features/shell/restricted-page";
import { sideLabels, sideNames } from "@/features/sides/labels";
import { SidePicker } from "@/features/sides/side-picker";
import { EmptyReason, emptyReasonOf } from "@/features/sync/empty-reason";
import { EmptyResult } from "@/features/sync/empty-result";
import { mutationFailureHandlers } from "@/features/sync/mutation-message";
import { useMutate } from "@/features/sync/use-mutate";
import { Deletion, usePendingDelete } from "@/features/sync/use-pending-delete";
import {
  conflictFailureOf,
  SubmitStatus,
  submitFailed,
  submitIdle,
  submitting,
} from "@/lib/submit-status";
import { saveTactic } from "./save-tactic";
import { newTarget, saveConflictOf, SaveTarget } from "./save-target";
import { TacticBoard } from "./tactic-board";
import { type CurrentTactic, TacticDraft } from "./tactic-draft";

export function NewTactic() {
  const access = useAccess();

  if (!can(access, "tactic.create")) {
    return <RestrictedPage title="Add Tactic" action="add Tactics" />;
  }

  return <TacticPage initial={creating} />;
}

export function TacticDetails({ tacticId }: { tacticId: string }) {
  const access = useAccess();
  const navigate = useNavigate();
  const [entry, details] = useQuery(queries.tactics.byId({ id: tacticId }));
  const { mutateConfirmed, status } = useMutate();
  const { deletion, confirmDelete } = usePendingDelete(tacticId);

  if (!can(access, "tactic.read")) {
    return <RestrictedPage title="Tactics" />;
  }

  if (Deletion.guards.Deleting(deletion)) {
    return <LoadingState label={`Deleting ${deletion.name}…`} />;
  }

  return (
    <>
      <SubmitFailure status={status} />
      <TacticPage
        initial={viewing}
        current={
          entry && {
            ...entry,
            side: entry.side ?? "any",
            version: versionOf(entry),
            grenadeLineupIds: Array.map(entry.links, (link) => link.grenadeLineupId),
          }
        }
        deleted={!entry && EmptyReason.$is("Missing")(emptyReasonOf(details))}
        unavailable={
          <EmptyResult details={details} loadingLabel="Loading Tactic…" subject="this Tactic">
            <ContentState
              icon={WaypointsIcon}
              heading="h1"
              title="Tactic not found"
              hint="It may have been deleted. Return to Tactics and choose another Tactic."
            />
          </EmptyResult>
        }
        onDelete={(name) =>
          void confirmDelete({
            name,
            mutation: mutateConfirmed(mutators.tactics.delete({ id: tacticId })),
            onDeleted: () => void navigate({ to: "/tactics", replace: true }),
          })
        }
      />
    </>
  );
}

const TacticEditing = Schema.TaggedUnion({
  Viewing: {},
  Editing: {
    draft: TacticDraft,
    nameTouched: Schema.Boolean,
    target: SaveTarget,
    saveStatus: SubmitStatus,
  },
});
type TacticEditing = typeof TacticEditing.Type;
type EditingTactic = typeof TacticEditing.cases.Editing.Type;

const viewing = TacticEditing.cases.Viewing.make({});

const editing = (draft: TacticDraft, target: SaveTarget) =>
  TacticEditing.cases.Editing.make({
    draft,
    nameTouched: false,
    target,
    saveStatus: submitIdle,
  });

const creating = editing(
  {
    name: "",
    mapId: "",
    side: "any",
    description: "",
    drawings: [],
    grenadeLineupIds: [],
  },
  newTarget,
);

function TacticPage({
  initial,
  current,
  deleted = false,
  unavailable = null,
  onDelete,
}: {
  initial: TacticEditing;
  current?: CurrentTactic | undefined;
  deleted?: boolean;
  unavailable?: ReactNode;
  onDelete?: (name: string) => void;
}) {
  const access = useAccess();
  const navigate = useNavigate();
  const back = () => void navigate({ to: "/tactics" });
  const nameId = useId();
  const [editState, setEditState] = useState(initial);
  const saveAttempt = useRef<AbortController | null>(null);
  useEffect(() => () => saveAttempt.current?.abort(), []);

  const draft = TacticEditing.guards.Editing(editState) ? editState.draft : undefined;
  const saveStatus = TacticEditing.guards.Editing(editState) ? editState.saveStatus : submitIdle;
  const target = TacticEditing.guards.Editing(editState) ? editState.target : newTarget;
  const isNew = SaveTarget.guards.New(target);
  const updateEditing = (update: (state: EditingTactic) => TacticEditing) =>
    setEditState((previous) =>
      TacticEditing.guards.Editing(previous) ? update(previous) : previous,
    );
  const updateDraft = (update: (draft: TacticDraft) => TacticDraft) =>
    updateEditing((state) => ({ ...state, draft: update(state.draft) }));
  const setSaveStatus = (next: SubmitStatus) =>
    updateEditing((state) => ({ ...state, saveStatus: next }));
  const [ids, setIds] = useState<string[]>([]);
  const [guide, setGuide] = useState<string>();
  const saving = SubmitStatus.guards.Submitting(saveStatus);
  const { mutateConfirmed } = useMutate();
  const [maps, mapDetails] = useQuery(queries.maps.list());

  const tactic = draft ?? current;
  const tacticMap = Array.findFirst(maps, (item) => item.id === tactic?.mapId);
  const canSaveAsNew = can(access, "tactic.create") && Option.isSome(tacticMap);
  const conflict = saveConflictOf(target, { current, deleted, canSaveAsNew });
  const conflictFailure = conflictFailureOf({ saveStatus, conflict });
  const savesAsNew = Option.isSome(conflictFailure) && deleted && canSaveAsNew;
  const saveBlocked = Option.isSome(conflictFailure) && !savesAsNew;
  const shownStatus = Option.getOrElse(conflictFailure, () => saveStatus);
  const [landingSpots, spotDetails] = useQuery(
    Option.isSome(tacticMap) &&
      queries.grenadeLineups.landingSpotsOfMap({ mapId: tacticMap.value.id }),
  );

  const options = useMemo(
    () =>
      Array.flatMap(landingSpots ?? [], (spot) =>
        Array.map(spot.grenadeLineups, (item) => ({
          id: item.id,
          name: item.name,
          detail: `${spot.name} · ${grenadeLabels[item.grenade]} · ${sideLabels[item.side]}`,
        })),
      ),
    [landingSpots],
  );
  const radars = Array.map(Option.isSome(tacticMap) ? tacticMap.value.radars : [], viewedRadarOf);

  const closeGuide = () => setGuide(undefined);
  const editor = useGrenadeLineupEditor({
    radars,
    landingSpots: landingSpots ?? [],
    filter: defaultFilter,
    onSaved: closeGuide,
  });

  const { linked, shown, shownLineups } = useMemo(() => {
    const linked = new globalThis.Set([...ids, ...(tactic?.grenadeLineupIds ?? [])]);
    const shown = pipe(
      landingSpots ?? [],
      Array.map((spot) => ({
        ...spot,
        grenadeLineups: Array.filter(spot.grenadeLineups, (item) => linked.has(item.id)),
      })),
      Array.filter((spot) => Array.isReadonlyArrayNonEmpty(spot.grenadeLineups)),
    );

    return { linked, shown, shownLineups: Array.flatMap(shown, (spot) => spot.grenadeLineups) };
  }, [landingSpots, ids, tactic?.grenadeLineupIds]);
  usePreloadGrenadeLineupMedia(draft ? undefined : shownLineups);

  if (!tactic) {
    return unavailable;
  }

  const mentions = { links: grenadeLineupLinks, options, onChange: setIds, onOpen: setGuide };

  async function save() {
    if (!draft || Option.isNone(tacticMap) || saving || saveBlocked) {
      return;
    }

    const controller = new AbortController();
    saveAttempt.current = controller;
    const nextTarget = savesAsNew ? newTarget : target;
    updateEditing((state) => ({ ...state, target: nextTarget, saveStatus: submitting }));
    const result: Exit.Exit<string | SubmitStatus> = await Effect.runPromiseExit(
      saveTactic(
        {
          existingId: SaveTarget.match(nextTarget, {
            New: () => Option.none(),
            Existing: ({ tacticId }) => Option.some(tacticId),
          }),
          mapId: tacticMap.value.id,
          draft,
        },
        (tactic) =>
          SaveTarget.match(nextTarget, {
            New: () => mutateConfirmed(mutators.tactics.create(tactic)),
            Existing: ({ expectedVersion }) =>
              mutateConfirmed(mutators.tactics.update({ ...tactic, expectedVersion })),
          }),
      ).pipe(Effect.catchTags(mutationFailureHandlers)),
      { signal: controller.signal },
    );

    if (controller.signal.aborted) {
      return;
    }

    if (Exit.isFailure(result)) {
      setSaveStatus(
        submitFailed(
          "Saving the Tactic stopped unexpectedly. Check Tactics for the saved changes before trying again.",
        ),
      );
    } else if (typeof result.value === "string") {
      if (SaveTarget.guards.Existing(nextTarget)) {
        setEditState(viewing);
      } else {
        void navigate({
          to: "/tactics/$tacticId",
          params: { tacticId: result.value },
          replace: true,
        });
      }
    } else {
      setSaveStatus(result.value);
    }
  }

  function startEditing() {
    if (!current) {
      return;
    }

    const nextDrawings = Array.filter(current.drawings, (drawing) =>
      Array.some(radars, (radar) => radar.id === drawing.radarId),
    );
    const nextGrenadeLineupIds = Array.filter(current.grenadeLineupIds, (id) =>
      Array.some(options, (item) => item.id === id),
    );

    setEditState(
      editing(
        { ...current, drawings: nextDrawings, grenadeLineupIds: nextGrenadeLineupIds },
        SaveTarget.cases.Existing.make({
          tacticId: current.id,
          expectedVersion: current.version,
        }),
      ),
    );
  }

  const linkedOptions = Array.filter(options, (item) => linked.has(item.id));
  const hasMapContent = Array.isReadonlyArrayNonEmpty(draft?.drawings ?? []) || linked.size > 0;
  const noMaps = Array.isReadonlyArrayEmpty(maps);
  const mapPrompt = noMaps
    ? "Add a Map before creating a Tactic."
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
  const spotsReason = emptyReasonOf(spotDetails);
  const nameMissing = draft !== undefined && draft.name.trim() === "";
  const nameInvalid =
    nameMissing && TacticEditing.guards.Editing(editState) && editState.nameTouched;
  const descriptionTooLong =
    draft !== undefined && draft.description.length > maxTacticDescriptionLength;
  const boardMode = draft ? "edit" : "view";
  const updateDrawings = draft
    ? (drawings: Drawings) => updateDraft((previous) => ({ ...previous, drawings }))
    : undefined;
  const cancel = () => {
    if (isNew) {
      back();
    } else {
      setEditState(viewing);
    }
  };

  const actions = (
    <footer className="flex flex-wrap justify-end gap-2 empty:hidden">
      {draft ? (
        <>
          <Button variant="outline" disabled={saving} onClick={cancel}>
            Cancel
          </Button>
          <Button
            disabled={
              saving || saveBlocked || Option.isNone(tacticMap) || nameMissing || descriptionTooLong
            }
            onClick={() => void save()}
          >
            {savesAsNew ? "Save as new Tactic" : "Save Tactic"}
          </Button>
        </>
      ) : (
        <>
          {can(access, "tactic.update") && (
            <Button
              variant="outline"
              disabled={Option.isNone(tacticMap) || spotDetails.type !== "complete"}
              onClick={startEditing}
            >
              <PencilIcon />
              Edit Tactic
            </Button>
          )}
          {can(access, "tactic.delete") && (
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="destructive" />}>
                <TrashIcon />
                Delete Tactic
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {tactic.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes the Tactic and its drawings, not the Grenade Lineups. This can’t be
                    undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => onDelete?.(tactic.name)}>
                    Delete Tactic
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </>
      )}
    </footer>
  );

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div inert={saving} className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
          {draft ? (
            <>
              <Field data-invalid={nameInvalid}>
                <FieldLabel htmlFor={nameId} className="text-sm font-semibold">
                  Tactic name
                </FieldLabel>
                <Input
                  id={nameId}
                  placeholder="Tactic name"
                  className="h-10"
                  value={draft.name}
                  maxLength={maxTacticNameLength}
                  aria-invalid={nameInvalid}
                  onBlur={() => updateEditing((state) => ({ ...state, nameTouched: true }))}
                  onChange={(event) =>
                    updateEditing((state) => ({
                      ...state,
                      nameTouched: true,
                      draft: { ...state.draft, name: event.target.value },
                    }))
                  }
                />
                {nameInvalid && <FieldError>The Tactic name is missing. Enter a name.</FieldError>}
              </Field>
              <div className="flex flex-wrap items-end gap-3">
                <MapPicker
                  maps={mapChoices(maps)}
                  value={draft.mapId}
                  disabled={!isNew || hasMapContent}
                  onChange={(mapId) => updateDraft((previous) => ({ ...previous, mapId }))}
                />
                <SidePicker
                  value={draft.side}
                  onChange={(side) => updateDraft((previous) => ({ ...previous, side }))}
                />
              </div>
              {isNew && hasMapContent && (
                <p className="text-xs text-muted-foreground">
                  Remove drawings and linked Grenade Lineups to change the Map.
                </p>
              )}
              <Field data-invalid={descriptionTooLong}>
                <MarkdownEditor
                  className="[&_[contenteditable]]:min-h-96"
                  label="Tactic description"
                  defaultValue={draft.description}
                  placeholder="Describe the round…"
                  mentions={mentions}
                  invalid={descriptionTooLong}
                  onChange={(description) =>
                    updateDraft((previous) => ({ ...previous, description }))
                  }
                />
                <FieldDescription>
                  Type @ to mention a Grenade Lineup by name and show it on the Radar.
                </FieldDescription>
                {descriptionTooLong && (
                  <FieldError>
                    Shorten the description to at most{" "}
                    {maxTacticDescriptionLength.toLocaleString("en")} characters.
                  </FieldError>
                )}
              </Field>
            </>
          ) : (
            <>
              <h1 className="text-xl font-bold wrap-anywhere">{tactic.name}</h1>
              <p className="text-sm font-semibold">
                {Option.isSome(tacticMap) && tacticMap.value.name} · {sideNames[tactic.side]}
              </p>
              <MarkdownView markdown={tactic.description} mentions={mentions} />
            </>
          )}
          {Option.isSome(tacticMap) && (
            <div className="flex flex-col gap-2 border-t pt-3">
              <h2 className="text-sm font-semibold">Grenade Lineups</h2>
              {draft && (
                <GrenadeLineupPicker
                  options={Array.filter(options, (item) => !linked.has(item.id))}
                  onAdd={(id) =>
                    updateDraft((previous) => ({
                      ...previous,
                      grenadeLineupIds: [...previous.grenadeLineupIds, id],
                    }))
                  }
                  disabled={draft.grenadeLineupIds.length >= maxTacticGrenadeLineups}
                />
              )}
              {Array.map(linkedOptions, (item) => (
                <div key={item.id} className="flex items-center justify-between gap-2">
                  <Button
                    variant="link"
                    className="h-auto min-w-0 flex-wrap justify-start px-0 whitespace-normal"
                    onClick={() => setGuide(item.id)}
                  >
                    {item.name}
                    <span className="text-xs text-muted-foreground">{item.detail}</span>
                  </Button>
                  {draft &&
                    (Array.contains(draft.grenadeLineupIds, item.id) ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${item.name}`}
                        onClick={() =>
                          updateDraft((previous) => ({
                            ...previous,
                            grenadeLineupIds: Array.filter(
                              previous.grenadeLineupIds,
                              (id) => id !== item.id,
                            ),
                          }))
                        }
                      >
                        <XIcon />
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">Mentioned</span>
                    ))}
                </div>
              ))}
              {!draft && !linked.size && (
                <ContentState icon={CrosshairIcon} title="No Grenade Lineups linked." />
              )}
            </div>
          )}
        </div>
        {Option.isSome(tacticMap) ? (
          <TacticBoard
            key={`${tacticMap.value.id}:${boardMode}`}
            radars={radars}
            landingSpots={shown}
            drawings={tactic.drawings}
            onOpen={setGuide}
            onChange={updateDrawings}
          />
        ) : (
          missingMap
        )}
      </div>
      <SubmitFailure status={shownStatus} />
      {EmptyReason.$is("Failed")(spotsReason) && (
        <LoadFailure subject="this Map’s Grenade Lineups" onRetry={spotsReason.retry} />
      )}
      {actions}
      {guide &&
        (editor.isOpen ? (
          editor.dialog
        ) : (
          <GrenadeLineupGuide
            grenadeLineupId={guide}
            onClose={closeGuide}
            onEdit={editor.edit}
            onDeleted={() => {
              updateDraft((previous) => ({
                ...previous,
                grenadeLineupIds: Array.filter(previous.grenadeLineupIds, (id) => id !== guide),
              }));
            }}
          />
        ))}
    </section>
  );
}
