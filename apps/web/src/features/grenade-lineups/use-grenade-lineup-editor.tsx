import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { Grenade } from "@cs-grenade/contracts/grenades";
import type { Side } from "@cs-grenade/contracts/sides";
import type { LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";
import type { RadarsUpperFloorFirst } from "@/features/maps/viewed-radar";

import { useQuery } from "@rocicorp/zero/react";
import { Array, Effect, Option, pipe, Schema, Struct } from "effect";
import { SecureRandom } from "effect/crypto";
import { useState } from "react";

import { GrenadeLineupId, LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";
import { mutators, queries } from "@cs-grenade/sync";

import { useMutate } from "@/features/sync/use-mutate";
import { grenadeLineupConflictOf } from "./grenade-lineup-conflict";
import { matchesFilter } from "./grenade-lineup-filter";
import {
  emptyGrenadeLineupFields,
  type GrenadeLineupEdit,
  GrenadeLineupFields,
} from "./grenade-lineup-form";
import { GrenadeLineupFormDialog } from "./grenade-lineup-form-dialog";

const Editing = Schema.TaggedUnion({
  Closed: {},
  Add: { fields: Schema.toType(GrenadeLineupFields) },
  Edit: {
    grenadeLineupId: Schema.String,
    expectedVersion: Schema.Int,
    fields: Schema.toType(GrenadeLineupFields),
  },
});
type Editing = typeof Editing.Type;

export interface SavedGrenadeLineupView {
  readonly radar: Option.Option<string>;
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
  const [editing, setEditing] = useState<Editing>(() => Editing.cases.Closed.make({}));
  const isOpen = !Editing.guards.Closed(editing);
  const isEditing = Editing.guards.Edit(editing);
  const { mutateConfirmed } = useMutate();
  const [latest, latestDetails] = useQuery(
    isEditing && queries.grenadeLineups.byId({ id: editing.grenadeLineupId }),
  );
  const conflict = isEditing
    ? grenadeLineupConflictOf(editing, {
        latest: Option.fromUndefinedOr(latest),
        isComplete: latestDetails.type === "complete",
      })
    : Option.none();

  const save = Effect.fn("GrenadeLineups.submit")(function* (draft: GrenadeLineupDraft) {
    if (Editing.guards.Closed(editing)) {
      return yield* Effect.interrupt;
    }

    const random = yield* SecureRandom.SecureRandom;
    const uuid = yield* random.uuidV4();
    const id = Editing.guards.Edit(editing) ? editing.grenadeLineupId : GrenadeLineupId.make(uuid);
    const changes = Struct.assign(draft, { id });
    yield* Editing.guards.Edit(editing)
      ? mutateConfirmed(
          mutators.grenadeLineups.update({ ...changes, expectedVersion: editing.expectedVersion }),
        )
      : mutateConfirmed(mutators.grenadeLineups.create(changes));

    const chosen = draft.landingSpot;
    const nextSide = matchesFilter(draft, { ...filter, grenade: draft.grenade })
      ? filter.side
      : "any";
    const nextRadar = LandingSpotChoice.match(chosen, {
      New: (spot) => Option.some(spot.radarId),
      Existing: (spot) =>
        pipe(
          landingSpots,
          Array.findFirst((item) => item.id === spot.id),
          Option.map((item) => item.radarId),
        ),
    });
    onSaved({
      radar: nextRadar,
      grenade: draft.grenade,
      side: nextSide,
      landingSpot: chosen.id,
      grenadeLineup: id,
    });
  }, Effect.provide(SecureRandom.layerWebCrypto));

  const dialog = (
    <GrenadeLineupFormDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setEditing(Editing.cases.Closed.make({}));
        }
      }}
      title={isEditing ? "Edit Grenade Lineup" : "Add Grenade Lineup"}
      description="Place it on the Map, say how to throw it, and show it with images or a video."
      submitLabel={isEditing ? "Save changes" : "Add Grenade Lineup"}
      initial={Editing.match(editing, {
        Closed: () => emptyGrenadeLineupFields(filter),
        Add: ({ fields }) => fields,
        Edit: ({ fields }) => fields,
      })}
      radars={radars}
      landingSpots={landingSpots}
      conflict={conflict}
      onSave={save}
    />
  );

  return {
    add: () => setEditing(Editing.cases.Add.make({ fields: emptyGrenadeLineupFields(filter) })),
    edit: (grenadeLineupId: string, { expectedVersion, fields }: GrenadeLineupEdit) =>
      setEditing(Editing.cases.Edit.make({ grenadeLineupId, expectedVersion, fields })),
    isOpen,
    dialog,
  };
}
