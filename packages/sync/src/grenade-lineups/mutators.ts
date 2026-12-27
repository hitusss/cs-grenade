import type { MediaUse } from "../media/attach.ts";

import { Array, Option, Clock, Effect, Schema } from "effect";

import {
  describesOtherMovement,
  GrenadeLineupDraft,
  GrenadeLineupId,
  LandingSpotId,
  LandingSpotChoice,
} from "@cs-grenade/contracts/grenade-lineups";
import { MapId, RadarId } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";

import { can } from "../access/access.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { lockRow } from "../lock-row.ts";
import { attachMedia, detachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { rejectStaleVersion } from "../reject-stale-version.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { initialVersion } from "../version.ts";
import { canChangeGrenadeLineup } from "./can-change.ts";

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

export const StoredGrenadeLineup = Schema.Struct({
  id: GrenadeLineupId,
  landingSpotId: LandingSpotId,
  createdById: Schema.NullOr(Schema.NonEmptyString),
  videoMediaId: Schema.NullOr(MediaId),
});
export type StoredGrenadeLineup = typeof StoredGrenadeLineup.Type;

const VersionedGrenadeLineup = Schema.Struct({
  ...StoredGrenadeLineup.fields,
  version: Schema.Int,
});
const StoredImage = Schema.Struct({ mediaId: MediaId, sortOrder: Schema.Int });

const RadarMap = Schema.Struct({ mapId: MapId });
const LandingSpotMap = Schema.Struct({ radar: Schema.OptionFromUndefinedOr(RadarMap) });

const chooseLandingSpot = Effect.fn(syncOperation("GrenadeLineups.chooseLandingSpot"))(function* (
  { tx, now }: MediaUse,
  choice: LandingSpotChoice,
) {
  if (LandingSpotChoice.guards.Existing(choice)) {
    const landingSpot = yield* query("GrenadeLineups.landingSpot", {
      schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: LandingSpotId })),
      run: () => tx.run(zql.landingSpot.where("id", choice.id).one()),
    });
    if (Option.isNone(landingSpot)) {
      return yield* Effect.fail(
        Rejection.cases.MissingLandingSpot.make({ landingSpotId: choice.id }),
      );
    }
  } else {
    yield* rejectExistingId(tx, {
      lookup: zql.landingSpot.where("id", choice.id).one(),
      onConflict: Rejection.cases.DuplicateLandingSpot.make({ landingSpotId: choice.id }),
    });

    const radar = yield* query("GrenadeLineups.radar", {
      schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: RadarId })),
      run: () => tx.run(zql.radar.where("id", choice.radarId).one()),
    });
    if (Option.isNone(radar)) {
      return yield* Effect.fail(Rejection.cases.MissingRadar.make({ radarId: choice.radarId }));
    }

    yield* operation("GrenadeLineups.insertLandingSpot", () =>
      tx.mutate.landingSpot.insert({
        id: choice.id,
        radarId: choice.radarId,
        name: choice.name,
        x: choice.x,
        y: choice.y,
        createdAt: now,
        updatedAt: now,
      }),
    );
  }

  return choice.id;
});

const rejectThrowFromAnotherMap = Effect.fn(
  syncOperation("GrenadeLineups.rejectThrowFromAnotherMap"),
)(function* (
  { tx }: MediaUse,
  {
    landingSpotId,
    throwRadarId,
  }: { readonly landingSpotId: LandingSpotId; readonly throwRadarId: RadarId },
) {
  const landingSpot = yield* query("GrenadeLineups.landingSpotMap", {
    schema: Schema.OptionFromUndefinedOr(LandingSpotMap),
    run: () => tx.run(zql.landingSpot.where("id", landingSpotId).related("radar").one()),
  });
  if (Option.isNone(landingSpot) || Option.isNone(landingSpot.value.radar)) {
    return yield* Effect.fail(Rejection.cases.MissingLandingSpot.make({ landingSpotId }));
  }

  const throwRadar = yield* query("GrenadeLineups.throwRadar", {
    schema: Schema.OptionFromUndefinedOr(RadarMap),
    run: () => tx.run(zql.radar.where("id", throwRadarId).one()),
  });
  if (Option.isNone(throwRadar)) {
    return yield* Effect.fail(Rejection.cases.MissingThrowRadar.make({ throwRadarId }));
  }

  if (landingSpot.value.radar.value.mapId !== throwRadar.value.mapId) {
    return yield* Effect.fail(
      Rejection.cases.ThrowOnAnotherMap.make({ landingSpotId, throwRadarId }),
    );
  }
});

const removeLandingSpotIfUnused = Effect.fn(
  syncOperation("GrenadeLineups.removeLandingSpotIfUnused"),
)(function* ({ tx }: MediaUse, landingSpotId: LandingSpotId) {
  yield* lockRow(tx, { table: "landingSpot", id: landingSpotId });
  const remainingGrenadeLineup = yield* query("GrenadeLineups.remaining", {
    schema: Schema.OptionFromUndefinedOr(DeleteGrenadeLineup),
    run: () => tx.run(zql.grenadeLineup.where("landingSpotId", landingSpotId).one()),
  });
  if (Option.isNone(remainingGrenadeLineup)) {
    yield* operation("GrenadeLineups.deleteLandingSpot", () =>
      tx.mutate.landingSpot.delete({ id: landingSpotId }),
    );
  }
});

const saveImages = Effect.fn(syncOperation("GrenadeLineups.saveImages"))(function* (
  use: MediaUse,
  {
    grenadeLineupId,
    mediaIds,
  }: { readonly grenadeLineupId: GrenadeLineupId; readonly mediaIds: ReadonlyArray<MediaId> },
) {
  const { tx } = use;
  const current = yield* query("GrenadeLineups.images", {
    schema: Schema.Array(StoredImage),
    run: () => tx.run(zql.grenadeLineupImage.where("grenadeLineupId", grenadeLineupId)),
  });

  for (const image of current) {
    if (!Array.contains(mediaIds, image.mediaId)) {
      yield* operation("GrenadeLineups.deleteImage", () =>
        tx.mutate.grenadeLineupImage.delete({ mediaId: image.mediaId }),
      );
      yield* detachMedia(use, image.mediaId);
    }
  }

  for (const [nextSortOrder, mediaId] of mediaIds.entries()) {
    const existingImage = Array.findFirst(current, (image) => image.mediaId === mediaId);
    if (Option.isNone(existingImage)) {
      yield* attachMedia(use, { mediaId, kind: "grenadeLineupImage" });
      yield* operation("GrenadeLineups.insertImage", () =>
        tx.mutate.grenadeLineupImage.insert({ mediaId, grenadeLineupId, sortOrder: nextSortOrder }),
      );
    } else if (existingImage.value.sortOrder !== nextSortOrder) {
      yield* operation("GrenadeLineups.updateImage", () =>
        tx.mutate.grenadeLineupImage.update({ mediaId, sortOrder: nextSortOrder }),
      );
    }
  }
});

const columnsOf = (
  args: SaveGrenadeLineup,
  { landingSpotId, now }: { readonly landingSpotId: LandingSpotId; readonly now: number },
) => ({
  id: args.id,
  landingSpotId,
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

export const deleteGrenadeLineupKeepingLandingSpot = Effect.fn(
  syncOperation("GrenadeLineups.deleteKeepingLandingSpot"),
)(function* (use: MediaUse, grenadeLineup: StoredGrenadeLineup) {
  // Postgres cascades to the images, but Zero's client store needs them deleted too.
  yield* saveImages(use, { grenadeLineupId: grenadeLineup.id, mediaIds: [] });
  yield* operation("GrenadeLineups.deleteRow", () =>
    use.tx.mutate.grenadeLineup.delete({ id: grenadeLineup.id }),
  );

  if (grenadeLineup.videoMediaId !== null) {
    yield* detachMedia(use, grenadeLineup.videoMediaId);
  }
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
        lookup: zql.grenadeLineup.where("id", args.id).one(),
        onConflict: Rejection.cases.DuplicateGrenadeLineup.make({ grenadeLineupId: args.id }),
      });

      const now = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now };
      const landingSpotId = yield* chooseLandingSpot(use, args.landingSpot);
      yield* rejectThrowFromAnotherMap(use, {
        landingSpotId,
        throwRadarId: args.throwPosition.radarId,
      });
      if (args.media.videoMediaId !== null) {
        yield* attachMedia(use, { mediaId: args.media.videoMediaId, kind: "grenadeLineupVideo" });
      }

      yield* operation("GrenadeLineups.insert", () =>
        tx.mutate.grenadeLineup.insert({
          ...columnsOf(args, { landingSpotId, now }),
          createdById: ctx.userID,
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
        !canChangeGrenadeLineup(ctx.access, {
          grenadeLineup: current,
          permission: "grenadeLineup.update",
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

      const nextUpdatedAt = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now: nextUpdatedAt };
      const nextLandingSpotId = yield* chooseLandingSpot(use, args.landingSpot);
      yield* rejectThrowFromAnotherMap(use, {
        landingSpotId: nextLandingSpotId,
        throwRadarId: args.throwPosition.radarId,
      });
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
          ...columnsOf(args, { landingSpotId: nextLandingSpotId, now: nextUpdatedAt }),
          version: args.expectedVersion + 1,
        }),
      );
      yield* saveImages(use, { grenadeLineupId: args.id, mediaIds: args.media.imageMediaIds });
      if (current.landingSpotId !== nextLandingSpotId) {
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
        !canChangeGrenadeLineup(ctx.access, { grenadeLineup, permission: "grenadeLineup.delete" })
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
