import type { Access } from "../access/access.ts";
import type { MediaUse } from "../media/attach.ts";

import { Clock, Effect, Schema } from "effect";

import {
  describesOtherMovement,
  GrenadeLineupDraft,
  GrenadeLineupId,
  LandingSpotId,
  type LandingSpotChoice,
} from "@cs-grenade/contracts/grenade-lineups";
import { MapId, RadarId } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";

import { can } from "../access/access.ts";
import { defineWorkflow } from "../define.ts";
import { operation, query, reject } from "../errors.ts";
import { attachMedia, detachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";

const SaveGrenadeLineup = Schema.Struct({
  id: GrenadeLineupId,
  ...GrenadeLineupDraft.fields,
}).check(describesOtherMovement);
interface SaveGrenadeLineup extends Schema.Schema.Type<typeof SaveGrenadeLineup> {}
const DeleteGrenadeLineup = Schema.Struct({ id: GrenadeLineupId });

export const StoredGrenadeLineup = Schema.Struct({
  id: GrenadeLineupId,
  landingSpotId: LandingSpotId,
  createdById: Schema.NullOr(Schema.NonEmptyString),
  videoMediaId: Schema.NullOr(MediaId),
});
export interface StoredGrenadeLineup extends Schema.Schema.Type<typeof StoredGrenadeLineup> {}
const StoredImage = Schema.Struct({ mediaId: MediaId, sortOrder: Schema.Int });
const RadarMap = Schema.Struct({ mapId: MapId });
const LandingSpotMap = Schema.Struct({ radar: Schema.UndefinedOr(RadarMap) });

export const canChangeGrenadeLineup = (
  access: Access,
  grenadeLineup: { readonly createdById: string | null },
  permission: "grenadeLineup.update" | "grenadeLineup.delete",
): boolean =>
  can(access, permission) ||
  (grenadeLineup.createdById === access.userID && can(access, "grenadeLineup.create"));

const chooseLandingSpot = Effect.fn(syncOperation("GrenadeLineups.chooseLandingSpot"))(function* (
  { tx, now }: MediaUse,
  choice: LandingSpotChoice,
) {
  if (choice._tag === "Existing") {
    const spot = yield* query(
      "GrenadeLineups.landingSpot",
      Schema.UndefinedOr(Schema.Struct({ id: LandingSpotId })),
      () => tx.run(zql.landingSpot.where("id", choice.id).one()),
    );
    if (spot === undefined) return yield* reject("That Landing Spot no longer exists.");
    return choice.id;
  }
  yield* rejectExistingId(
    tx,
    zql.landingSpot.where("id", choice.id).one(),
    "A Landing Spot with this id already exists.",
  );
  const radar = yield* query(
    "GrenadeLineups.radar",
    Schema.UndefinedOr(Schema.Struct({ id: RadarId })),
    () => tx.run(zql.radar.where("id", choice.radarId).one()),
  );
  if (radar === undefined) return yield* reject("That Radar no longer exists.");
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
  return choice.id;
});

const rejectThrowFromAnotherMap = Effect.fn(
  syncOperation("GrenadeLineups.rejectThrowFromAnotherMap"),
)(function* ({ tx }: MediaUse, landingSpotId: LandingSpotId, throwRadarId: RadarId) {
  const landingSpot = yield* query(
    "GrenadeLineups.landingSpotMap",
    Schema.UndefinedOr(LandingSpotMap),
    () => tx.run(zql.landingSpot.where("id", landingSpotId).related("radar").one()),
  );
  if (landingSpot?.radar === undefined) return yield* reject("That Landing Spot no longer exists.");
  const throwRadar = yield* query("GrenadeLineups.throwRadar", Schema.UndefinedOr(RadarMap), () =>
    tx.run(zql.radar.where("id", throwRadarId).one()),
  );
  if (throwRadar === undefined)
    return yield* reject("The Throw Position's Radar no longer exists.");
  if (landingSpot.radar.mapId !== throwRadar.mapId) {
    return yield* reject("Throw from the same Map as the Landing Spot.");
  }
});

const removeLandingSpotIfUnused = Effect.fn(
  syncOperation("GrenadeLineups.removeLandingSpotIfUnused"),
)(function* ({ tx }: MediaUse, landingSpotId: LandingSpotId) {
  const remaining = yield* query(
    "GrenadeLineups.remaining",
    Schema.UndefinedOr(DeleteGrenadeLineup),
    () => tx.run(zql.grenadeLineup.where("landingSpotId", landingSpotId).one()),
  );
  if (remaining === undefined)
    yield* operation("GrenadeLineups.deleteLandingSpot", () =>
      tx.mutate.landingSpot.delete({ id: landingSpotId }),
    );
});

const saveImages = Effect.fn(syncOperation("GrenadeLineups.saveImages"))(function* (
  use: MediaUse,
  grenadeLineupId: GrenadeLineupId,
  mediaIds: ReadonlyArray<MediaId>,
) {
  const { tx } = use;
  const current = yield* query("GrenadeLineups.images", Schema.Array(StoredImage), () =>
    tx.run(zql.grenadeLineupImage.where("grenadeLineupId", grenadeLineupId)),
  );
  for (const image of current) {
    if (!mediaIds.includes(image.mediaId)) {
      yield* operation("GrenadeLineups.deleteImage", () =>
        tx.mutate.grenadeLineupImage.delete({ mediaId: image.mediaId }),
      );
      yield* detachMedia(use, image.mediaId);
    }
  }
  for (const [sortOrder, mediaId] of mediaIds.entries()) {
    const kept = current.find((image) => image.mediaId === mediaId);
    if (kept === undefined) {
      yield* attachMedia(use, mediaId, "grenadeLineupImage");
      yield* operation("GrenadeLineups.insertImage", () =>
        tx.mutate.grenadeLineupImage.insert({ mediaId, grenadeLineupId, sortOrder }),
      );
    } else if (kept.sortOrder !== sortOrder) {
      yield* operation("GrenadeLineups.updateImage", () =>
        tx.mutate.grenadeLineupImage.update({ mediaId, sortOrder }),
      );
    }
  }
});

const columnsOf = (args: SaveGrenadeLineup, landingSpotId: LandingSpotId, now: number) => ({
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
  yield* saveImages(use, grenadeLineup.id, []);
  yield* operation("GrenadeLineups.deleteRow", () =>
    use.tx.mutate.grenadeLineup.delete({ id: grenadeLineup.id }),
  );
  if (grenadeLineup.videoMediaId !== null) yield* detachMedia(use, grenadeLineup.videoMediaId);
});

export const grenadeLineupMutators = {
  create: defineWorkflow("GrenadeLineups.create", SaveGrenadeLineup, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "grenadeLineup.create")) {
      return yield* reject("You can't add Grenade Lineups.");
    }
    yield* rejectExistingId(
      tx,
      zql.grenadeLineup.where("id", args.id).one(),
      "A Grenade Lineup with this id already exists.",
    );
    const now = yield* Clock.currentTimeMillis;
    const use = { tx, ctx, now };
    const landingSpotId = yield* chooseLandingSpot(use, args.landingSpot);
    yield* rejectThrowFromAnotherMap(use, landingSpotId, args.throwPosition.radarId);
    if (args.media.videoMediaId !== null) {
      yield* attachMedia(use, args.media.videoMediaId, "grenadeLineupVideo");
    }
    yield* operation("GrenadeLineups.insert", () =>
      tx.mutate.grenadeLineup.insert({
        ...columnsOf(args, landingSpotId, now),
        createdById: ctx.userID,
        createdAt: now,
      }),
    );
    yield* saveImages(use, args.id, args.media.imageMediaIds);
  }),
  update: defineWorkflow("GrenadeLineups.update", SaveGrenadeLineup, function* ({ tx, ctx, args }) {
    const current = yield* query(
      "GrenadeLineups.lookup",
      Schema.UndefinedOr(StoredGrenadeLineup),
      () => tx.run(zql.grenadeLineup.where("id", args.id).one()),
    );
    if (current === undefined) return yield* reject("That Grenade Lineup no longer exists.");
    if (
      ctx.location === "server" &&
      !canChangeGrenadeLineup(ctx.access, current, "grenadeLineup.update")
    ) {
      return yield* reject("You can't edit this Grenade Lineup.");
    }
    const now = yield* Clock.currentTimeMillis;
    const use = { tx, ctx, now };
    const landingSpotId = yield* chooseLandingSpot(use, args.landingSpot);
    yield* rejectThrowFromAnotherMap(use, landingSpotId, args.throwPosition.radarId);
    const video = { current: current.videoMediaId, next: args.media.videoMediaId };
    if (video.current !== null && video.next !== null) {
      yield* replaceMedia(use, video.current, video.next, "grenadeLineupVideo");
    } else if (video.next !== null) {
      yield* attachMedia(use, video.next, "grenadeLineupVideo");
    } else if (video.current !== null) {
      yield* detachMedia(use, video.current);
    }
    yield* operation("GrenadeLineups.updateRow", () =>
      tx.mutate.grenadeLineup.update(columnsOf(args, landingSpotId, now)),
    );
    yield* saveImages(use, args.id, args.media.imageMediaIds);
    if (current.landingSpotId !== landingSpotId) {
      yield* removeLandingSpotIfUnused(use, current.landingSpotId);
    }
  }),
  delete: defineWorkflow(
    "GrenadeLineups.delete",
    DeleteGrenadeLineup,
    function* ({ tx, ctx, args }) {
      const grenadeLineup = yield* query(
        "GrenadeLineups.lookup",
        Schema.UndefinedOr(StoredGrenadeLineup),
        () => tx.run(zql.grenadeLineup.where("id", args.id).one()),
      );
      if (grenadeLineup === undefined) return;
      if (
        ctx.location === "server" &&
        !canChangeGrenadeLineup(ctx.access, grenadeLineup, "grenadeLineup.delete")
      ) {
        return yield* reject("You can't delete this Grenade Lineup.");
      }
      const use = { tx, ctx, now: yield* Clock.currentTimeMillis };
      yield* deleteGrenadeLineupKeepingLandingSpot(use, grenadeLineup);
      yield* removeLandingSpotIfUnused(use, grenadeLineup.landingSpotId);
    },
  ),
};
