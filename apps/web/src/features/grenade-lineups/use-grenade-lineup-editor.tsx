import type { Grenade, GrenadeLineupDraft, Side } from "@cs-grenade/contracts/grenade-lineups";
import type { LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";
import type { GrenadeLineupFields } from "./grenade-lineup-form";
import type { RadarsUpperFloorFirst } from "@/features/maps/radar-order";

import { Effect, Struct } from "effect";
import { useState } from "react";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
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

export interface SavedGrenadeLineupView {
  readonly radar: string | undefined;
  readonly grenade: Grenade;
  readonly side: Side;
  readonly landingSpot: string;
  readonly grenadeLineup: string;
}

export function useGrenadeLineupEditor({
  radars,
  landingSpots,
  filter,
  onSaved,
}: {
  radars: RadarsUpperFloorFirst;
  landingSpots: ReadonlyArray<LandingSpot>;
  filter: GrenadeLineupFilter;
  onSaved: (view: SavedGrenadeLineupView) => void;
}) {
  const [editing, setEditing] = useState<Editing>();
  const { mutateConfirmed } = useMutate();

  const save = Effect.fn("GrenadeLineups.submit")(function* (draft: GrenadeLineupDraft) {
    if (editing === undefined) return yield* Effect.interrupt;
    const id =
      editing.mode === "edit" ? editing.grenadeLineupId : GrenadeLineupId.make(crypto.randomUUID());
    const changes = Struct.assign(draft, { id });
    yield* mutateConfirmed(
      editing.mode === "edit"
        ? mutators.grenadeLineups.update(changes)
        : mutators.grenadeLineups.create(changes),
    );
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
  });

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
      onSave={save}
    />
  );

  return {
    add: () => setEditing({ mode: "add", fields: emptyGrenadeLineupFields(filter) }),
    edit: (grenadeLineupId: string, fields: GrenadeLineupFields) =>
      setEditing({ mode: "edit", grenadeLineupId, fields }),
    isOpen: editing !== undefined,
    dialog,
  };
}
