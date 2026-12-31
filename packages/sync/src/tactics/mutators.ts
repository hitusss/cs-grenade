import { Array, Option, Clock, Effect, Schema } from "effect";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { MapId } from "@cs-grenade/contracts/maps";
import { TacticDraft, TacticId } from "@cs-grenade/contracts/tactics";

import { can } from "../access/access.ts";
import { canChangeContent } from "../access/can-change-content.ts";
import { CreatorId } from "../access/creator-id.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { rejectStaleVersion } from "../reject-stale-version.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { initialVersion } from "../version.ts";
import { checkMap } from "./check-map.ts";
import { keepRadarsWhileSaving } from "./keep-radars-while-saving.ts";
import { saveLinks } from "./save-links.ts";

const UpdateTactic = Schema.Struct({ ...TacticDraft.fields, expectedVersion: Schema.Int });
const DeleteTactic = Schema.Struct({ id: TacticId });

const columnsOf = ({ id, name, side, mapId, description, drawings }: TacticDraft) => ({
  id,
  name,
  side,
  mapId,
  description,
  drawings,
});

export const tacticMutators = {
  create: defineWorkflow("Tactics.create", {
    schema: TacticDraft,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "tactic.create")) {
        return yield* Effect.fail(Rejection.cases.CannotCreateTactic.make({ tacticId: args.id }));
      }

      yield* rejectExistingId(tx, {
        lookup: zql.tactic.where("id", args.id),
        onConflict: Rejection.cases.DuplicateTactic.make({ tacticId: args.id }),
      });

      yield* keepRadarsWhileSaving(tx, args.mapId);
      yield* checkMap(tx, args);

      const now = yield* Clock.currentTimeMillis;

      yield* operation("Tactics.insert", () =>
        tx.mutate.tactic.insert({
          ...columnsOf(args),
          createdById: ctx.userId,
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
      const storedTactic = yield* query("Tactics.lookup", {
        schema: Schema.OptionFromUndefinedOr(
          Schema.Struct({
            mapId: MapId,
            createdById: CreatorId,
            version: Schema.Int,
            links: Schema.Array(Schema.Struct({ grenadeLineupId: GrenadeLineupId })),
          }),
        ),
        run: () => tx.run(zql.tactic.where("id", args.id).related("links").one()),
      });
      const missingTactic = Rejection.cases.MissingTactic.make({
        tacticId: args.id,
        mapId: args.mapId,
      });
      if (Option.isNone(storedTactic)) {
        return yield* Effect.fail(missingTactic);
      }

      const current = storedTactic.value;
      if (
        ctx.location === "server" &&
        !canChangeContent(ctx.access, {
          content: "tactic",
          action: "update",
          createdById: current.createdById,
        })
      ) {
        return yield* Effect.fail(Rejection.cases.CannotEditTactic.make({ tacticId: args.id }));
      }

      if (current.mapId !== args.mapId) {
        return yield* Effect.fail(missingTactic);
      }

      yield* keepRadarsWhileSaving(tx, args.mapId);
      yield* rejectStaleVersion(tx, {
        table: "tactic",
        id: args.id,
        currentVersion: current.version,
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
      const linkedIds = Array.map(current.links, (link) => link.grenadeLineupId);
      yield* saveLinks(tx, { tactic: args, previous: linkedIds });
    },
  }),
  delete: defineWorkflow("Tactics.delete", {
    schema: DeleteTactic,
    body: function* ({ tx, ctx, args }) {
      const storedTactic = yield* query("Tactics.lookup", {
        schema: Schema.OptionFromUndefinedOr(Schema.Struct({ createdById: CreatorId })),
        run: () => tx.run(zql.tactic.where("id", args.id).one()),
      });
      if (Option.isNone(storedTactic)) {
        return;
      }

      const { createdById } = storedTactic.value;
      if (
        ctx.location === "server" &&
        !canChangeContent(ctx.access, { content: "tactic", action: "delete", createdById })
      ) {
        return yield* Effect.fail(Rejection.cases.CannotDeleteTactic.make({ tacticId: args.id }));
      }

      yield* operation("Tactics.deleteRow", () => tx.mutate.tactic.delete({ id: args.id }));
    },
  }),
};
