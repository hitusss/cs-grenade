import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Array, Clock, Effect, Option, Schema } from "effect";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { MapId } from "@cs-grenade/contracts/maps";
import { TacticDraft, TacticId } from "@cs-grenade/contracts/tactics";
import { initialVersion } from "@cs-grenade/contracts/version";

import { can } from "../access/access.ts";
import { canChangeContent } from "../access/can-change-content.ts";
import { CreatorId } from "../access/creator-id.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { rejectStaleVersion } from "../reject-stale-version.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { keepRadarsWhileSaving } from "./keep-radars-while-saving.ts";
import { rejectContentOutsideMap } from "./reject-content-outside-map.ts";
import { saveLinks } from "./save-links.ts";

const CreateTactic = Schema.Struct({ id: TacticId, ...TacticDraft.fields });
type CreateTactic = typeof CreateTactic.Type;

const UpdateTactic = Schema.Struct({ ...CreateTactic.fields, expectedVersion: Schema.Int });

const DeleteTactic = Schema.Struct({ id: TacticId });

const columnsOf = ({ id, name, side, mapId, description, drawings }: CreateTactic) => ({
  id,
  name,
  side,
  mapId,
  description,
  drawings,
});

const StoredTactic = Schema.Struct({
  mapId: MapId,
  createdById: CreatorId,
  version: Schema.Int,
  links: Schema.Array(Schema.Struct({ grenadeLineupId: GrenadeLineupId })),
});

const findStoredTactic = (tx: Transaction<SyncSchema>, tacticId: TacticId) =>
  query("Tactics.lookup", {
    schema: Schema.OptionFromUndefinedOr(StoredTactic),
    run: () => tx.run(zql.tactic.where("id", tacticId).related("links").one()),
  });

export const tacticMutators = {
  create: defineWorkflow("Tactics.create", {
    schema: CreateTactic,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "tactic.create")) {
        return yield* Effect.fail(Rejection.cases.CannotCreateTactic.make({ tacticId: args.id }));
      }

      yield* rejectExistingId(tx, {
        lookup: zql.tactic.where("id", args.id),
        onConflict: Rejection.cases.DuplicateTactic.make({ tacticId: args.id }),
      });

      yield* keepRadarsWhileSaving(tx, args.mapId);
      yield* rejectContentOutsideMap(tx, args);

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
      yield* saveLinks(tx, {
        tacticId: args.id,
        grenadeLineupIds: args.grenadeLineupIds,
        previous: [],
      });
    },
  }),
  update: defineWorkflow("Tactics.update", {
    schema: UpdateTactic,
    body: function* ({ tx, ctx, args }) {
      const storedTactic = yield* findStoredTactic(tx, args.id);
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

      yield* rejectContentOutsideMap(tx, args);

      const nextUpdatedAt = yield* Clock.currentTimeMillis;

      yield* operation("Tactics.updateRow", () =>
        tx.mutate.tactic.update({
          ...columnsOf(args),
          version: args.expectedVersion + 1,
          updatedAt: nextUpdatedAt,
        }),
      );
      const linkedIds = Array.map(current.links, (link) => link.grenadeLineupId);
      yield* saveLinks(tx, {
        tacticId: args.id,
        grenadeLineupIds: args.grenadeLineupIds,
        previous: linkedIds,
      });
    },
  }),
  delete: defineWorkflow("Tactics.delete", {
    schema: DeleteTactic,
    body: function* ({ tx, ctx, args }) {
      const storedTactic = yield* findStoredTactic(tx, args.id);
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
