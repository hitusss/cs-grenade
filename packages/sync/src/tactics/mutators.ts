import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Clock, Effect, Schema } from "effect";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { MapId, RadarId } from "@cs-grenade/contracts/maps";
import { Tactic, TacticId } from "@cs-grenade/contracts/tactics";

import { can } from "../access/access.ts";
import { defineWorkflow } from "../define.ts";
import { operation, query, reject } from "../errors.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { zql } from "../schema.ts";

const checkMap = Effect.fnUntraced(function* (tx: Transaction<SyncSchema>, tactic: Tactic) {
  const map = yield* query(
    "Tactics.map",
    Schema.UndefinedOr(Schema.Struct({ radars: Schema.Array(Schema.Struct({ id: RadarId })) })),
    () => tx.run(zql.map.where("id", tactic.mapId).related("radars").one()),
  );
  if (!map) return yield* reject("That Map no longer exists.");
  const ids = new Set(map.radars.map((radar) => radar.id));
  if (tactic.drawings.some((drawing) => !ids.has(drawing.radarId)))
    return yield* reject("Draw only on this Map's Radars.");
  if (tactic.grenadeLineupIds.length) {
    const entries = yield* query(
      "Tactics.grenadeLineups",
      Schema.Array(Schema.Struct({ id: GrenadeLineupId })),
      () =>
        tx.run(
          zql.grenadeLineup
            .where("id", "IN", tactic.grenadeLineupIds)
            .whereExists("landingSpot", (spot) =>
              spot.whereExists("radar", (radar) => radar.where("mapId", tactic.mapId)),
            ),
        ),
    );
    if (entries.length !== tactic.grenadeLineupIds.length)
      return yield* reject("Choose distinct Grenade Lineups from this Map.");
  }
});

const saveLinks = Effect.fnUntraced(function* (
  tx: Transaction<SyncSchema>,
  tactic: Tactic,
  previous: readonly { grenadeLineupId: string }[],
) {
  const next = new Set<string>(tactic.grenadeLineupIds);
  for (const { grenadeLineupId } of previous) {
    if (!next.delete(grenadeLineupId))
      yield* operation("Tactics.unlink", () =>
        tx.mutate.tacticGrenadeLineup.delete({ tacticId: tactic.id, grenadeLineupId }),
      );
  }
  for (const grenadeLineupId of next)
    yield* operation("Tactics.link", () =>
      tx.mutate.tacticGrenadeLineup.insert({ tacticId: tactic.id, grenadeLineupId }),
    );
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
  create: defineWorkflow("Tactics.create", Tactic, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "tactic.create"))
      return yield* reject("You can't add Tactics.");
    yield* rejectExistingId(
      tx,
      zql.tactic.where("id", args.id).one(),
      "That Tactic already exists.",
    );
    yield* checkMap(tx, args);
    const now = yield* Clock.currentTimeMillis;
    yield* operation("Tactics.insert", () =>
      tx.mutate.tactic.insert({
        ...columnsOf(args),
        createdById: ctx.userID,
        createdAt: now,
        updatedAt: now,
      }),
    );
    yield* saveLinks(tx, args, []);
  }),
  update: defineWorkflow("Tactics.update", Tactic, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "tactic.update"))
      return yield* reject("You can't edit Tactics.");
    const current = yield* query(
      "Tactics.lookup",
      Schema.UndefinedOr(
        Schema.Struct({
          mapId: MapId,
          links: Schema.Array(Schema.Struct({ grenadeLineupId: GrenadeLineupId })),
        }),
      ),
      () => tx.run(zql.tactic.where("id", args.id).related("links").one()),
    );
    if (current?.mapId !== args.mapId)
      return yield* reject("That Tactic no longer exists on this Map.");
    yield* checkMap(tx, args);
    const updatedAt = yield* Clock.currentTimeMillis;
    yield* operation("Tactics.updateRow", () =>
      tx.mutate.tactic.update({ ...columnsOf(args), updatedAt }),
    );
    yield* saveLinks(tx, args, current.links);
  }),
  delete: defineWorkflow(
    "Tactics.delete",
    Schema.Struct({ id: TacticId }),
    function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "tactic.delete"))
        return yield* reject("You can't delete Tactics.");
      yield* operation("Tactics.deleteRow", () => tx.mutate.tactic.delete({ id: args.id }));
    },
  ),
};
