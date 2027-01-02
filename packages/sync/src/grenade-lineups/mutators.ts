import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Clock, Effect, Option, Schema } from "effect";

import {
  describesOtherMovement,
  GrenadeLineupDraft,
  GrenadeLineupId,
  LandingSpotChoice,
} from "@cs-grenade/contracts/grenade-lineups";
import { initialVersion } from "@cs-grenade/contracts/version";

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
import { checkPlacement } from "./check-placement.ts";
import { deleteGrenadeLineupKeepingLandingSpot } from "./delete-grenade-lineup.ts";
import { saveImages } from "./images.ts";
import {
  insertNewLandingSpot,
  loadMapOfLandingSpot,
  removeLandingSpotIfUnused,
} from "./landing-spot.ts";
import { StoredGrenadeLineup } from "./stored-grenade-lineup.ts";

const CreateGrenadeLineup = Schema.Struct({
  id: GrenadeLineupId,
  ...GrenadeLineupDraft.fields,
}).check(describesOtherMovement);
type CreateGrenadeLineup = typeof CreateGrenadeLineup.Type;

const UpdateGrenadeLineup = Schema.Struct({
  ...CreateGrenadeLineup.fields,
  expectedVersion: Schema.Int,
}).check(describesOtherMovement);

const DeleteGrenadeLineup = Schema.Struct({ id: GrenadeLineupId });

const VersionedGrenadeLineup = Schema.Struct({
  ...StoredGrenadeLineup.fields,
  version: Schema.Int,
});

const findStoredGrenadeLineup = (tx: Transaction<SyncSchema>, grenadeLineupId: GrenadeLineupId) =>
  query("GrenadeLineups.lookup", {
    schema: Schema.OptionFromUndefinedOr(VersionedGrenadeLineup),
    run: () => tx.run(zql.grenadeLineup.where("id", grenadeLineupId).one()),
  });

const columnsOf = (args: CreateGrenadeLineup, { now }: { readonly now: number }) => ({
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
    schema: CreateGrenadeLineup,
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
      const storedGrenadeLineup = yield* findStoredGrenadeLineup(tx, args.id);
      if (Option.isNone(storedGrenadeLineup)) {
        return yield* Effect.fail(
          Rejection.cases.MissingGrenadeLineup.make({ grenadeLineupId: args.id }),
        );
      }

      const current = storedGrenadeLineup.value;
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
      const currentMapId = yield* loadMapOfLandingSpot(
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
      const video = {
        current: current.videoMediaId,
        next: Option.fromNullishOr(args.media.videoMediaId),
      };
      if (Option.isSome(video.current) && Option.isSome(video.next)) {
        yield* replaceMedia(use, {
          current: video.current.value,
          next: video.next.value,
          kind: "grenadeLineupVideo",
        });
      } else if (Option.isSome(video.next)) {
        yield* attachMedia(use, { mediaId: video.next.value, kind: "grenadeLineupVideo" });
      } else if (Option.isSome(video.current)) {
        yield* detachMedia(use, video.current.value);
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
      const storedGrenadeLineup = yield* findStoredGrenadeLineup(tx, args.id);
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
