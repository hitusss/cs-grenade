import { Option, Clock, Effect, Schema } from "effect";

import {
  describesOtherMovement,
  GrenadeLineupDraft,
  GrenadeLineupId,
  LandingSpotChoice,
} from "@cs-grenade/contracts/grenade-lineups";

import { can } from "../access/access.ts";
import { canChangeContent } from "../access/can-change-content.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { lockRow } from "../lock-row.ts";
import { attachMedia, detachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { rejectStaleVersion } from "../reject-stale-version.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { initialVersion } from "../version.ts";
import { checkPlacement } from "./check-placement.ts";
import { deleteGrenadeLineupKeepingLandingSpot } from "./delete-grenade-lineup.ts";
import { saveImages } from "./images.ts";
import {
  findMapOfLandingSpot,
  insertNewLandingSpot,
  removeLandingSpotIfUnused,
} from "./landing-spot.ts";
import { StoredGrenadeLineup } from "./stored-grenade-lineup.ts";

const SaveGrenadeLineup = Schema.Struct({
  id: GrenadeLineupId,
  ...GrenadeLineupDraft.fields,
}).check(describesOtherMovement);
type SaveGrenadeLineup = typeof SaveGrenadeLineup.Type;
const UpdateGrenadeLineup = Schema.Struct({
  ...SaveGrenadeLineup.fields,
  expectedVersion: Schema.Int,
}).check(describesOtherMovement);
const DeleteGrenadeLineup = Schema.Struct({ id: GrenadeLineupId });

const VersionedGrenadeLineup = Schema.Struct({
  ...StoredGrenadeLineup.fields,
  version: Schema.Int,
});

const columnsOf = (args: SaveGrenadeLineup, { now }: { readonly now: number }) => ({
  id: args.id,
  landingSpotId: args.landingSpot.id,
  name: args.name,
  grenade: args.grenade,
  side: args.side,
  throwRadarId: args.throwPosition.radarId,
  throwX: args.throwPosition.x,
  throwY: args.throwPosition.y,
  mouseButton: args.mouseButton,
  jumpThrow: args.jumpThrow,
  movement: args.movement,
  otherMovement: args.otherMovement,
  airTime: args.airTime,
  description: args.description,
  videoMediaId: args.media.videoMediaId,
  updatedAt: now,
});

export const grenadeLineupMutators = {
  create: defineWorkflow("GrenadeLineups.create", {
    schema: SaveGrenadeLineup,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "grenadeLineup.create")) {
        return yield* Effect.fail(
          Rejection.cases.CannotCreateGrenadeLineup.make({ grenadeLineupId: args.id }),
        );
      }

      yield* rejectExistingId(tx, {
        lookup: zql.grenadeLineup.where("id", args.id),
        onConflict: Rejection.cases.DuplicateGrenadeLineup.make({ grenadeLineupId: args.id }),
      });

      yield* checkPlacement(tx, args);

      const now = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now };
      yield* insertNewLandingSpot(use, args.landingSpot);
      if (args.media.videoMediaId !== null) {
        yield* attachMedia(use, { mediaId: args.media.videoMediaId, kind: "grenadeLineupVideo" });
      }

      yield* operation("GrenadeLineups.insert", () =>
        tx.mutate.grenadeLineup.insert({
          ...columnsOf(args, { now }),
          createdById: ctx.userId,
          version: initialVersion,
          createdAt: now,
        }),
      );
      yield* saveImages(use, { grenadeLineupId: args.id, mediaIds: args.media.imageMediaIds });
    },
  }),
  update: defineWorkflow("GrenadeLineups.update", {
    schema: UpdateGrenadeLineup,
    body: function* ({ tx, ctx, args }) {
      const existingGrenadeLineup = yield* query("GrenadeLineups.lookup", {
        schema: Schema.OptionFromUndefinedOr(VersionedGrenadeLineup),
        run: () => tx.run(zql.grenadeLineup.where("id", args.id).one()),
      });
      if (Option.isNone(existingGrenadeLineup)) {
        return yield* Effect.fail(
          Rejection.cases.MissingGrenadeLineup.make({ grenadeLineupId: args.id }),
        );
      }

      const current = existingGrenadeLineup.value;
      if (
        ctx.location === "server" &&
        !canChangeContent(ctx.access, {
          content: "grenadeLineup",
          action: "update",
          createdById: current.createdById,
        })
      ) {
        return yield* Effect.fail(
          Rejection.cases.CannotEditGrenadeLineup.make({ grenadeLineupId: args.id }),
        );
      }

      yield* rejectStaleVersion(tx, {
        table: "grenadeLineup",
        id: args.id,
        currentVersion: current.version,
        expectedVersion: args.expectedVersion,
        onStale: Rejection.cases.StaleGrenadeLineup.make({ grenadeLineupId: args.id }),
      });

      const nextMapId = yield* checkPlacement(tx, args);
      const currentMapId = yield* findMapOfLandingSpot(
        tx,
        LandingSpotChoice.cases.Existing.make({ id: current.landingSpotId }),
      );
      if (nextMapId !== currentMapId) {
        return yield* Effect.fail(
          Rejection.cases.GrenadeLineupOnAnotherMap.make({ grenadeLineupId: args.id }),
        );
      }

      const nextUpdatedAt = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now: nextUpdatedAt };
      yield* insertNewLandingSpot(use, args.landingSpot);
      const video = { current: current.videoMediaId, next: args.media.videoMediaId };
      if (video.current !== null && video.next !== null) {
        yield* replaceMedia(use, {
          current: video.current,
          next: video.next,
          kind: "grenadeLineupVideo",
        });
      } else if (video.next !== null) {
        yield* attachMedia(use, { mediaId: video.next, kind: "grenadeLineupVideo" });
      } else if (video.current !== null) {
        yield* detachMedia(use, video.current);
      }

      yield* operation("GrenadeLineups.updateRow", () =>
        tx.mutate.grenadeLineup.update({
          ...columnsOf(args, { now: nextUpdatedAt }),
          version: args.expectedVersion + 1,
        }),
      );
      yield* saveImages(use, { grenadeLineupId: args.id, mediaIds: args.media.imageMediaIds });
      if (current.landingSpotId !== args.landingSpot.id) {
        yield* removeLandingSpotIfUnused(use, current.landingSpotId);
      }
    },
  }),
  delete: defineWorkflow("GrenadeLineups.delete", {
    schema: DeleteGrenadeLineup,
    body: function* ({ tx, ctx, args }) {
      yield* lockRow(tx, { table: "grenadeLineup", id: args.id });
      const storedGrenadeLineup = yield* query("GrenadeLineups.lookup", {
        schema: Schema.OptionFromUndefinedOr(StoredGrenadeLineup),
        run: () => tx.run(zql.grenadeLineup.where("id", args.id).one()),
      });
      if (Option.isNone(storedGrenadeLineup)) {
        return;
      }

      const grenadeLineup = storedGrenadeLineup.value;
      if (
        ctx.location === "server" &&
        !canChangeContent(ctx.access, {
          content: "grenadeLineup",
          action: "delete",
          createdById: grenadeLineup.createdById,
        })
      ) {
        return yield* Effect.fail(
          Rejection.cases.CannotDeleteGrenadeLineup.make({ grenadeLineupId: args.id }),
        );
      }

      const now = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now };
      yield* deleteGrenadeLineupKeepingLandingSpot(use, grenadeLineup);
      yield* removeLandingSpotIfUnused(use, grenadeLineup.landingSpotId);
    },
  }),
};
