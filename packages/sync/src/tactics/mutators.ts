import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Array, Option, Clock, Effect, Iterable, Schema } from "effect";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { MapId, RadarId } from "@cs-grenade/contracts/maps";
import { Tactic, TacticId } from "@cs-grenade/contracts/tactics";

import { can } from "../access/access.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { rejectStaleVersion } from "../reject-stale-version.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { initialVersion } from "../version.ts";
import { TacticLineupConflict } from "./rejections.ts";

const UpdateTactic = Schema.Struct({ ...Tactic.fields, expectedVersion: Schema.Int });

const checkMap = Effect.fnUntraced(function* (tx: Transaction<SyncSchema>, tactic: Tactic) {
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
    const invalidLink = (conflict: TacticLineupConflict) =>
      Rejection.cases.InvalidTacticLineups.make({
        mapId: tactic.mapId,
        tacticId: tactic.id,
        conflict,
      });
    const linked = new globalThis.Set<GrenadeLineupId>();
    for (const grenadeLineupId of tactic.grenadeLineupIds) {
      if (linked.has(grenadeLineupId)) {
        return yield* Effect.fail(
          invalidLink(TacticLineupConflict.cases.Repeated.make({ grenadeLineupId })),
        );
      }

      linked.add(grenadeLineupId);
    }
    const entries = yield* query("Tactics.grenadeLineups", {
      schema: Schema.Array(Schema.Struct({ id: GrenadeLineupId })),
      run: () =>
        tx.run(
          zql.grenadeLineup
            .where("id", "IN", tactic.grenadeLineupIds)
            .whereExists("landingSpot", (spot) =>
              spot.whereExists("radar", (radar) => radar.where("mapId", tactic.mapId)),
            ),
        ),
    });
    for (const { id } of entries) {
      linked.delete(id);
    }
    const unavailable = Iterable.head(linked);
    if (Option.isSome(unavailable)) {
      return yield* Effect.fail(
        invalidLink(
          TacticLineupConflict.cases.UnavailableOnMap.make({ grenadeLineupId: unavailable.value }),
        ),
      );
    }
  }
});

const saveLinks = Effect.fnUntraced(function* (
  tx: Transaction<SyncSchema>,
  {
    tactic,
    previous,
  }: { readonly tactic: Tactic; readonly previous: readonly { grenadeLineupId: string }[] },
) {
  const next = new globalThis.Set<string>(tactic.grenadeLineupIds);
  for (const { grenadeLineupId } of previous) {
    if (!next.delete(grenadeLineupId)) {
      yield* operation("Tactics.unlink", () =>
        tx.mutate.tacticGrenadeLineup.delete({ tacticId: tactic.id, grenadeLineupId }),
      );
    }
  }
  for (const grenadeLineupId of next) {
    yield* operation("Tactics.link", () =>
      tx.mutate.tacticGrenadeLineup.insert({ tacticId: tactic.id, grenadeLineupId }),
    );
  }
});

const columnsOf = ({ id, name, side, mapId, description, drawings }: Tactic) => ({
  id,
  name,
  side,
  mapId,
  description,
  drawings,
});

export const tacticMutators = {
  create: defineWorkflow("Tactics.create", {
    schema: Tactic,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "tactic.create")) {
        return yield* Effect.fail(Rejection.cases.CannotCreateTactic.make({ tacticId: args.id }));
      }

      yield* rejectExistingId(tx, {
        lookup: zql.tactic.where("id", args.id).one(),
        onConflict: Rejection.cases.DuplicateTactic.make({ tacticId: args.id }),
      });

      yield* checkMap(tx, args);

      const now = yield* Clock.currentTimeMillis;

      yield* operation("Tactics.insert", () =>
        tx.mutate.tactic.insert({
          ...columnsOf(args),
          createdById: ctx.userID,
          version: initialVersion,
          createdAt: now,
          updatedAt: now,
        }),
      );
      yield* saveLinks(tx, { tactic: args, previous: [] });
    },
  }),
  update: defineWorkflow("Tactics.update", {
    schema: UpdateTactic,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "tactic.update")) {
        return yield* Effect.fail(Rejection.cases.CannotEditTactic.make({ tacticId: args.id }));
      }

      const current = yield* query("Tactics.lookup", {
        schema: Schema.OptionFromUndefinedOr(
          Schema.Struct({
            mapId: MapId,
            version: Schema.Int,
            links: Schema.Array(Schema.Struct({ grenadeLineupId: GrenadeLineupId })),
          }),
        ),
        run: () => tx.run(zql.tactic.where("id", args.id).related("links").one()),
      });
      if (Option.isNone(current) || current.value.mapId !== args.mapId) {
        return yield* Effect.fail(
          Rejection.cases.MissingTactic.make({ tacticId: args.id, mapId: args.mapId }),
        );
      }

      yield* rejectStaleVersion(tx, {
        table: "tactic",
        id: args.id,
        currentVersion: current.value.version,
        expectedVersion: args.expectedVersion,
        onStale: Rejection.cases.StaleTactic.make({ tacticId: args.id }),
      });

      yield* checkMap(tx, args);

      const nextUpdatedAt = yield* Clock.currentTimeMillis;

      yield* operation("Tactics.updateRow", () =>
        tx.mutate.tactic.update({
          ...columnsOf(args),
          version: args.expectedVersion + 1,
          updatedAt: nextUpdatedAt,
        }),
      );
      yield* saveLinks(tx, { tactic: args, previous: current.value.links });
    },
  }),
  delete: defineWorkflow("Tactics.delete", {
    schema: Schema.Struct({ id: TacticId }),
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "tactic.delete")) {
        return yield* Effect.fail(Rejection.cases.CannotDeleteTactic.make({ tacticId: args.id }));
      }

      yield* operation("Tactics.deleteRow", () => tx.mutate.tactic.delete({ id: args.id }));
    },
  }),
};
