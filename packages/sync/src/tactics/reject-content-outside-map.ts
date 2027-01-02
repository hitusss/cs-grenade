import type { TacticDraft, TacticId } from "@cs-grenade/contracts/tactics";
import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Array, Effect, Option, pipe, Schema } from "effect";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { query } from "../database.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { TacticGrenadeLineupConflict } from "./rejections.ts";

interface IdentifiedTactic extends TacticDraft {
  readonly id: TacticId;
}

export const rejectContentOutsideMap = Effect.fn("Tactics.rejectContentOutsideMap")(function* (
  tx: Transaction<SyncSchema>,
  tactic: IdentifiedTactic,
) {
  const map = yield* query("Tactics.map", {
    schema: Schema.OptionFromUndefinedOr(
      Schema.Struct({ radars: Schema.Array(Schema.Struct({ id: RadarId })) }),
    ),
    run: () => tx.run(zql.map.where("id", tactic.mapId).related("radars").one()),
  });
  if (Option.isNone(map)) {
    return yield* Effect.fail(Rejection.cases.MissingMap.make({ mapId: tactic.mapId }));
  }

  const ids = new globalThis.Set(Array.map(map.value.radars, (radar) => radar.id));
  const outside = Array.findFirst(tactic.drawings, (drawing) => !ids.has(drawing.radarId));
  if (Option.isSome(outside)) {
    return yield* Effect.fail(
      Rejection.cases.DrawingOutsideMap.make({
        mapId: tactic.mapId,
        tacticId: tactic.id,
        radarId: outside.value.radarId,
      }),
    );
  }

  if (Array.isReadonlyArrayNonEmpty(tactic.grenadeLineupIds)) {
    const invalidLink = (conflict: TacticGrenadeLineupConflict) =>
      Rejection.cases.InvalidTacticGrenadeLineups.make({
        mapId: tactic.mapId,
        tacticId: tactic.id,
        conflict,
      });

    const repeated = Array.findFirst(
      tactic.grenadeLineupIds,
      (id, index) => tactic.grenadeLineupIds.indexOf(id) !== index,
    );
    if (Option.isSome(repeated)) {
      return yield* Effect.fail(
        invalidLink(
          TacticGrenadeLineupConflict.cases.Repeated.make({ grenadeLineupId: repeated.value }),
        ),
      );
    }

    const available = yield* query("Tactics.grenadeLineups", {
      schema: Schema.Array(Schema.Struct({ id: GrenadeLineupId })),
      run: () =>
        tx.run(
          zql.grenadeLineup
            .where("id", "IN", tactic.grenadeLineupIds)
            .whereExists("landingSpot", (landingSpot) =>
              landingSpot.whereExists("radar", (radar) => radar.where("mapId", tactic.mapId)),
            ),
        ),
    });
    const unavailable = pipe(
      tactic.grenadeLineupIds,
      Array.difference(Array.map(available, ({ id }) => id)),
      Array.head,
    );
    if (Option.isSome(unavailable)) {
      return yield* Effect.fail(
        invalidLink(
          TacticGrenadeLineupConflict.cases.UnavailableOnMap.make({
            grenadeLineupId: unavailable.value,
          }),
        ),
      );
    }
  }
});
