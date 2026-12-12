import type { Grenade, GrenadeLineupDraft, Side } from "@cs-grenade/contracts/grenade-lineups";
import type { LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";
import type { GrenadeLineupFields } from "./grenade-lineup-form";
import type { ViewedRadar } from "@/features/maps/map-view";

import { useState } from "react";

import { mutators } from "@cs-grenade/sync";

import { useMutate } from "@/features/sync/use-mutate";
import { matchesFilter } from "./grenade-lineup-filter";
import { emptyGrenadeLineupFields } from "./grenade-lineup-form";
import { GrenadeLineupFormDialog } from "./grenade-lineup-form-dialog";

type Editing =
  | { readonly mode: "add"; readonly fields: GrenadeLineupFields }
  | {
      readonly mode: "edit";
      readonly grenadeLineupId: string;
      readonly fields: GrenadeLineupFields;
    };

/** What a Map shows once a Grenade Lineup is saved: it, with its Landing Spot selected. */
export interface SavedGrenadeLineupView {
  readonly radar: string | undefined;
  readonly grenade: Grenade;
  readonly side: Side;
  readonly landingSpot: string;
  readonly grenadeLineup: string;
}

/**
 * Adds and edits a Map's Grenade Lineups, in a dialog to render as `dialog`. Once one is
 * saved, `onSaved` gets what to show so it's in view, the filter allowing.
 */
export function useGrenadeLineupEditor({
  radars,
  landingSpots,
  filter,
  onSaved,
}: {
  radars: ReadonlyArray<ViewedRadar>;
  /** The Landing Spots already on the Map. */
  landingSpots: ReadonlyArray<LandingSpot>;
  filter: GrenadeLineupFilter;
  onSaved: (view: SavedGrenadeLineupView) => void;
}) {
  const [editing, setEditing] = useState<Editing>();
  const { mutateConfirmed } = useMutate();

  const save = async (current: Editing, draft: GrenadeLineupDraft) => {
    const id = current.mode === "edit" ? current.grenadeLineupId : crypto.randomUUID();
    const refused = await mutateConfirmed(
      current.mode === "edit"
        ? mutators.grenadeLineups.update({ id, ...draft })
        : mutators.grenadeLineups.create({ id, ...draft }),
    );
    if (refused !== undefined) return refused;
    setEditing(undefined);
    const chosen = draft.landingSpot;
    onSaved({
      radar:
        chosen._tag === "New"
          ? chosen.radarId
          : landingSpots.find((landingSpot) => landingSpot.id === chosen.id)?.radarId,
      grenade: draft.grenade,
      side: matchesFilter(draft, { ...filter, grenade: draft.grenade }) ? filter.side : "any",
      landingSpot: chosen.id,
      grenadeLineup: id,
    });
    return undefined;
  };

  const dialog = (
    <GrenadeLineupFormDialog
      open={editing !== undefined}
      onOpenChange={(open) => {
        if (!open) setEditing(undefined);
      }}
      title={editing?.mode === "edit" ? "Edit Grenade Lineup" : "Add Grenade Lineup"}
      description="Place it on the Map, say how to throw it, and show it with images or a video."
      submitLabel={editing?.mode === "edit" ? "Save changes" : "Add Grenade Lineup"}
      initial={editing?.fields ?? emptyGrenadeLineupFields(filter)}
      radars={radars}
      landingSpots={landingSpots}
      onSave={async (draft) => (editing === undefined ? undefined : save(editing, draft))}
    />
  );

  return {
    add: () => setEditing({ mode: "add", fields: emptyGrenadeLineupFields(filter) }),
    edit: (grenadeLineupId: string, fields: GrenadeLineupFields) =>
      setEditing({ mode: "edit", grenadeLineupId, fields }),
    dialog,
  };
}
